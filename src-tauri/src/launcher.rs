use crate::install::{has_missing_version_files, install_minecraft_version};
use crate::loaders::{install_mod_loader, maven_coord_to_rel_path};
use crate::models::{GameLogEvent, LaunchRequest};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{LazyLock, Mutex};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

static RUNNING_PIDS: LazyLock<Mutex<HashMap<String, u32>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

pub fn get_lumina_root() -> PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(".lumina")
}

/// Unified resolver for both isolated `.lumina/instances/<id>` and external mounted `.minecraft` dirs.
/// Sanitizes `instance_id` to prevent path traversal out of `.lumina/instances/`.
pub fn resolve_instance_game_dir(instance_id: &str, external_dir_path: Option<&str>) -> PathBuf {
    if let Some(ext) = external_dir_path.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        return PathBuf::from(ext.replace('/', std::path::MAIN_SEPARATOR_STR));
    }
    let safe_id: String = instance_id
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '\0'))
        .collect();
    let safe_id = safe_id.replace("..", "_");
    let final_id = if safe_id.is_empty() { "default" } else { safe_id.as_str() };
    get_lumina_root().join("instances").join(final_id)
}

/// Write default `lang:<code>` into `<game_dir>/options.txt` ONLY if `options.txt` does not exist yet
/// (first launch). Existing instances keep their in-game language untouched.
fn ensure_default_game_language(game_dir: &Path, game_language: Option<&str>) {
    let Some(lang) = game_language.map(|s| s.trim()).filter(|s| !s.is_empty()) else {
        return;
    };
    if !lang.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return;
    }
    let options_path = game_dir.join("options.txt");
    if options_path.exists() {
        return;
    }
    let _ = std::fs::write(&options_path, format!("lang:{lang}\n"));
}

/// Mask any active access token before emitting game log lines to the frontend.
fn redact_secret(line: &str, secret: &str) -> String {
    if secret.len() >= 12 && secret != "offline" && line.contains(secret) {
        line.replace(secret, "[REDACTED]")
    } else {
        line.to_string()
    }
}

fn current_mojang_os() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

fn rules_allowed(rules_opt: Option<&Vec<Value>>) -> bool {
    let Some(rules) = rules_opt else {
        return true;
    };
    let os_name = current_mojang_os();
    let mut allowed = false;
    for rule in rules {
        // Skip feature-gated rules (e.g. is_demo_user, has_custom_resolution)
        if rule.get("features").is_some() {
            continue;
        }
        let action = rule.get("action").and_then(|a| a.as_str()).unwrap_or("allow");
        let os_match = match rule.get("os").and_then(|o| o.get("name")).and_then(|n| n.as_str()) {
            Some(name) => name == os_name,
            None => true,
        };
        if os_match {
            allowed = action == "allow";
        }
    }
    allowed
}

fn lib_allowed(lib: &Value) -> bool {
    rules_allowed(lib.get("rules").and_then(|r| r.as_array()))
}

/// Library dedupe key (`group:artifact[:classifier]`) so child loader overrides vanilla libs.
fn lib_dedupe_key(lib: &Value, rel_path: &str) -> String {
    if let Some(name) = lib.get("name").and_then(|n| n.as_str()) {
        let parts: Vec<&str> = name.split(':').collect();
        if parts.len() >= 4 {
            return format!("{}:{}:{}", parts[0], parts[1], parts[3]);
        }
        if parts.len() >= 2 {
            return format!("{}:{}", parts[0], parts[1]);
        }
    }
    rel_path.to_string()
}

fn collect_libs_from_array(
    libs: &[Value],
    libraries_root: &Path,
    cp_order: &mut Vec<String>,
    cp_by_key: &mut HashMap<String, String>,
) {
    for lib in libs {
        if !lib_allowed(lib) {
            continue;
        }
        let rel = lib
            .pointer("/downloads/artifact/path")
            .and_then(|p| p.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .or_else(|| {
                lib.get("name")
                    .and_then(|n| n.as_str())
                    .and_then(maven_coord_to_rel_path)
            });

        if let Some(rel_path) = rel {
            let full = libraries_root.join(rel_path.replace('/', std::path::MAIN_SEPARATOR_STR));
            if full.exists() {
                let s = full.to_string_lossy().to_string();
                let key = lib_dedupe_key(lib, &rel_path);
                if !cp_by_key.contains_key(&key) {
                    cp_order.push(key.clone());
                }
                // Child libraries overwrite parent libraries of the same artifact
                cp_by_key.insert(key, s);
            }
        }
    }
}

fn extract_arg_strings(arr: &[Value]) -> Vec<String> {
    let mut out = Vec::new();
    for item in arr {
        if let Some(s) = item.as_str() {
            out.push(s.to_string());
        } else if let Some(obj) = item.as_object() {
            if !rules_allowed(obj.get("rules").and_then(|r| r.as_array())) {
                continue;
            }
            if let Some(v) = obj.get("value") {
                if let Some(s) = v.as_str() {
                    out.push(s.to_string());
                } else if let Some(list) = v.as_array() {
                    for el in list {
                        if let Some(s) = el.as_str() {
                            out.push(s.to_string());
                        }
                    }
                }
            }
        }
    }
    out
}

fn parse_arguments_from_node(
    node: &Value,
    libraries_root: &Path,
    natives_dir: &Path,
    version_name: &str,
    extra_jvm_args: &mut Vec<String>,
    extra_game_args: &mut Vec<String>,
) {
    const STANDARD_GAME_FLAGS: &[&str] = &[
        "--username",
        "--version",
        "--gameDir",
        "--assetsDir",
        "--assetIndex",
        "--uuid",
        "--accessToken",
        "--clientId",
        "--xuid",
        "--userType",
        "--versionType",
    ];

    if let Some(g_args) = node.pointer("/arguments/game").and_then(|a| a.as_array()) {
        let strings = extract_arg_strings(g_args);
        let mut skip_next = false;
        for s in strings {
            if skip_next {
                skip_next = false;
                continue;
            }
            if STANDARD_GAME_FLAGS.contains(&s.as_str()) {
                skip_next = true;
                continue;
            }
            if s.contains("${") {
                continue;
            }
            if !extra_game_args.contains(&s) {
                extra_game_args.push(s);
            }
        }
    }

    if let Some(j_args) = node.pointer("/arguments/jvm").and_then(|a| a.as_array()) {
        let sep_str = if cfg!(windows) { ";" } else { ":" };
        let lib_dir_str = libraries_root.to_string_lossy().to_string();
        let nat_dir_str = natives_dir.to_string_lossy().to_string();
        let strings = extract_arg_strings(j_args);
        let mut skip_next = false;
        for s in strings {
            if skip_next {
                skip_next = false;
                continue;
            }
            if s == "-cp" || s == "-classpath" {
                skip_next = true;
                continue;
            }
            if s.contains("${classpath}") {
                continue;
            }
            let replaced = s
                .replace("${library_directory}", &lib_dir_str)
                .replace("${classpath_separator}", sep_str)
                .replace("${natives_directory}", &nat_dir_str)
                .replace("${version_name}", version_name)
                .replace("${launcher_name}", "Axis")
                .replace("${launcher_version}", env!("CARGO_PKG_VERSION"));
            if !replaced.contains("${") && !replaced.starts_with("-Djava.library.path=") {
                extra_jvm_args.push(replaced);
            }
        }
    }
}

/// Read version JSON chain (supporting `inheritsFrom` for Fabric/Quilt/NeoForge/Forge AND HMCL/PCL `patches[]`).
fn resolve_launch_metadata(
    versions_root: &Path,
    version_dir: &Path,
    version_name: &str,
    libraries_root: &Path,
    natives_dir: &Path,
) -> (String, String, String, Vec<String>, Vec<String>) {
    let sep = if cfg!(windows) { ";" } else { ":" };
    let mut cp_order: Vec<String> = Vec::new();
    let mut cp_by_key: HashMap<String, String> = HashMap::new();
    let mut main_class = "net.minecraft.client.main.Main".to_string();
    let mut asset_index = version_name.to_string();
    let mut extra_jvm_args: Vec<String> = Vec::new();
    let mut extra_game_args: Vec<String> = Vec::new();
    let mut client_jar_path: Option<PathBuf> = None;

    // Build inheritance chain [root_parent, ..., child]
    let mut chain: Vec<(PathBuf, String, Value)> = Vec::new();
    let mut cur_dir = version_dir.to_path_buf();
    let mut cur_name = version_name.to_string();
    let mut guard = 0;

    while guard < 5 {
        guard += 1;
        let json_path = cur_dir.join(format!("{cur_name}.json"));
        let Ok(text) = std::fs::read_to_string(&json_path) else {
            break;
        };
        let Ok(meta) = serde_json::from_str::<Value>(&text) else {
            break;
        };
        let parent_id = meta
            .get("inheritsFrom")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        chain.push((cur_dir.clone(), cur_name.clone(), meta));

        if let Some(pid) = parent_id {
            cur_dir = versions_root.join(&pid);
            cur_name = pid;
        } else {
            break;
        }
    }

    // Apply from base parent -> child so child overrides mainClass, libraries, and appends args
    chain.reverse();

    for (dir, vname, meta) in &chain {
        let candidate_jar = dir.join(format!("{vname}.jar"));
        if candidate_jar.exists() {
            client_jar_path = Some(candidate_jar);
        }

        if let Some(mc) = meta.get("mainClass").and_then(|v| v.as_str()) {
            main_class = mc.to_string();
        }
        if let Some(ai) = meta.pointer("/assetIndex/id").and_then(|v| v.as_str()) {
            asset_index = ai.to_string();
        }
        if let Some(libs) = meta.get("libraries").and_then(|l| l.as_array()) {
            collect_libs_from_array(libs, libraries_root, &mut cp_order, &mut cp_by_key);
        }

        parse_arguments_from_node(
            meta,
            libraries_root,
            natives_dir,
            version_name,
            &mut extra_jvm_args,
            &mut extra_game_args,
        );

        // Support HMCL / PCL `patches[]` format
        if let Some(patches) = meta.get("patches").and_then(|p| p.as_array()) {
            for patch in patches {
                if let Some(mc) = patch.get("mainClass").and_then(|v| v.as_str()) {
                    main_class = mc.to_string();
                }
                if let Some(ai) = patch.pointer("/assetIndex/id").and_then(|v| v.as_str()) {
                    asset_index = ai.to_string();
                }
                if let Some(libs) = patch.get("libraries").and_then(|l| l.as_array()) {
                    collect_libs_from_array(libs, libraries_root, &mut cp_order, &mut cp_by_key);
                }
                parse_arguments_from_node(
                    patch,
                    libraries_root,
                    natives_dir,
                    version_name,
                    &mut extra_jvm_args,
                    &mut extra_game_args,
                );
            }
        }
    }

    let mut cp_entries: Vec<String> = cp_order
        .into_iter()
        .filter_map(|k| cp_by_key.remove(&k))
        .collect();

    if let Some(jar) = client_jar_path {
        let jar_str = jar.to_string_lossy().to_string();
        if !cp_entries.contains(&jar_str) {
            cp_entries.push(jar_str);
        }
    }

    (
        cp_entries.join(sep),
        main_class,
        asset_index,
        extra_jvm_args,
        extra_game_args,
    )
}

/// Find an already-installed loader profile in `.lumina/versions/` matching (mc_version, loader, loader_version).
fn find_installed_loader_profile(
    versions_root: &Path,
    mc_version: &str,
    loader: &str,
    loader_version: Option<&str>,
) -> Option<String> {
    let lv = loader_version
        .map(|s| s.trim())
        .filter(|s| !s.is_empty() && *s != "-" && !s.eq_ignore_ascii_case("Latest"));

    let candidates: Vec<String> = match (loader, lv) {
        ("Fabric", Some(v)) => vec![format!("fabric-loader-{v}-{mc_version}")],
        ("Quilt", Some(v)) => vec![format!("quilt-loader-{v}-{mc_version}")],
        ("NeoForge", Some(v)) => vec![
            format!("neoforge-{v}"),
            format!("{mc_version}-neoforge-{v}"),
            format!("{mc_version}-forge-{v}"),
        ],
        ("Forge", Some(v)) => vec![
            format!("{mc_version}-forge-{v}"),
            format!("forge-{mc_version}-{v}"),
        ],
        _ => Vec::new(),
    };

    for id in candidates {
        let json = versions_root.join(&id).join(format!("{id}.json"));
        if json.exists() {
            return Some(id);
        }
    }

    // Fallback scan if loader_version was "Latest"
    if let Ok(entries) = std::fs::read_dir(versions_root) {
        let loader_lower = loader.to_lowercase();
        for entry in entries.flatten() {
            if !entry.path().is_dir() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            let lower = name.to_lowercase();
            let json = entry.path().join(format!("{name}.json"));
            if !json.exists() || !lower.contains(&loader_lower) {
                continue;
            }
            if let Ok(txt) = std::fs::read_to_string(&json) {
                if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                    if val.get("inheritsFrom").and_then(|v| v.as_str()) == Some(mc_version) {
                        if let Some(v) = lv {
                            if name.contains(v) {
                                return Some(name);
                            }
                        } else {
                            return Some(name);
                        }
                    }
                }
            }
        }
    }

    None
}

/// Build full JVM arguments and spawn Minecraft (supports Axis isolated + Fabric/Quilt/NeoForge/Forge + external HMCL/PCL).
pub async fn spawn_minecraft(app: AppHandle, req: LaunchRequest) -> Result<u32, String> {
    let root = get_lumina_root();
    let mirror = req.mirror.as_deref().unwrap_or("BMCLAPI");

    let external_ver_dir = req
        .external_dir_path
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(|s| PathBuf::from(s.replace('/', std::path::MAIN_SEPARATOR_STR)));

    // Distinguish an imported `<dot_mc>/versions/<VerName>` folder (contains `<VerName>.json`)
    // from a newly created instance mounted to an external `<dot_mc>` working directory.
    let is_imported_version_dir = external_ver_dir.as_ref().is_some_and(|dir| {
        let Some(vname) = dir.file_name().map(|n| n.to_string_lossy().to_string()) else {
            return false;
        };
        dir.join(format!("{vname}.json")).exists()
    });

    let (game_dir, assets_dir, libraries_root, versions_root, version_dir, version_name, natives_dir) =
        if is_imported_version_dir {
            let ext_dir = external_ver_dir.unwrap_or_else(|| root.clone());
            let ver_name = ext_dir
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| req.mc_version.clone());
            let dot_mc = ext_dir
                .parent()
                .and_then(|p| p.parent())
                .map(|p| p.to_path_buf())
                .unwrap_or_else(|| root.clone());
            let nat_hmcl = ext_dir.join(format!("{ver_name}-natives"));
            let nat_dir = if nat_hmcl.exists() {
                nat_hmcl
            } else {
                ext_dir.join("natives")
            };
            (
                ext_dir.clone(),
                dot_mc.join("assets"),
                dot_mc.join("libraries"),
                dot_mc.join("versions"),
                ext_dir,
                ver_name,
                nat_dir,
            )
        } else {
            // Managed Axis instance (isolated OR newly created with external gameDir)
            if has_missing_version_files(&req.mc_version) {
                let _ = app.emit(
                    "game-log",
                    GameLogEvent {
                        instance_id: req.instance_id.clone(),
                        level: "INFO".to_string(),
                        thread: "Axis/PreCheck".to_string(),
                        message: format!(
                            "检测到 Minecraft {} 存在缺失的核心、依赖库或资产文件，正在自动补全...",
                            req.mc_version
                        ),
                    },
                );
                install_minecraft_version(&app, &req.mc_version, mirror).await?;
            }

            let v_root = root.join("versions");
            let resolved_profile_id = if !req.loader.eq_ignore_ascii_case("Vanilla")
                && !req.loader.trim().is_empty()
            {
                if let Some(existing) = find_installed_loader_profile(
                    &v_root,
                    &req.mc_version,
                    &req.loader,
                    req.loader_version.as_deref(),
                ) {
                    existing
                } else {
                    let _ = app.emit(
                        "game-log",
                        GameLogEvent {
                            instance_id: req.instance_id.clone(),
                            level: "INFO".to_string(),
                            thread: "Axis/Loader".to_string(),
                            message: format!(
                                "正在安装 {} {} 加载器依赖与运行配置...",
                                req.loader,
                                req.loader_version.as_deref().unwrap_or("Latest")
                            ),
                        },
                    );
                    let installed = install_mod_loader(
                        &app,
                        &req.mc_version,
                        &req.loader,
                        req.loader_version.as_deref(),
                        mirror,
                        Some(&req.java_path),
                    )
                    .await?;
                    installed.profile_id
                }
            } else {
                req.mc_version.clone()
            };

            let g_dir = external_ver_dir
                .unwrap_or_else(|| resolve_instance_game_dir(&req.instance_id, None));
            (
                g_dir.clone(),
                root.join("assets"),
                root.join("libraries"),
                v_root.clone(),
                v_root.join(&resolved_profile_id),
                resolved_profile_id,
                g_dir.join("natives"),
            )
        };

    tokio::fs::create_dir_all(&game_dir)
        .await
        .map_err(|e| format!("初始化实例目录失败: {e}"))?;
    tokio::fs::create_dir_all(&natives_dir)
        .await
        .map_err(|e| format!("初始化 natives 目录失败: {e}"))?;

    ensure_default_game_language(&game_dir, req.game_language.as_deref());

    let (classpath, main_class, asset_index, extra_jvm, extra_game) = resolve_launch_metadata(
        &versions_root,
        &version_dir,
        &version_name,
        &libraries_root,
        &natives_dir,
    );

    let mut args = vec![
        format!("-Xmx{}M", req.memory_mb),
        "-Xms512M".to_string(),
        "-XX:+UseG1GC".to_string(),
        format!("-Djava.library.path={}", natives_dir.display()),
        "-Dminecraft.launcher.brand=Axis".to_string(),
        format!("-Dminecraft.launcher.version={}", env!("CARGO_PKG_VERSION")),
    ];
    args.extend(extra_jvm);

    if classpath.is_empty() {
        return Err(format!(
            "未解析到版本 {} 的核心类路径（请确认版本文件已完整下载）",
            version_name
        ));
    }

    if req.auth_type == "authlib" {
        if let Some(server) = &req.authlib_server {
            let injector = root.join("authlib-injector.jar");
            if injector.exists() {
                args.push(format!("-javaagent:{}={}", injector.display(), server));
            }
        }
    }

    if !classpath.is_empty() {
        args.push("-cp".to_string());
        args.push(classpath);
    }
    let access_token_for_redact = req.access_token.clone();
    args.extend([
        main_class,
        "--username".to_string(),
        req.username,
        "--version".to_string(),
        version_name,
        "--gameDir".to_string(),
        game_dir.to_string_lossy().to_string(),
        "--assetsDir".to_string(),
        assets_dir.to_string_lossy().to_string(),
        "--assetIndex".to_string(),
        asset_index,
        "--uuid".to_string(),
        req.uuid,
        "--accessToken".to_string(),
        req.access_token,
        "--userType".to_string(),
        if req.auth_type == "microsoft" {
            "msa".to_string()
        } else {
            "legacy".to_string()
        },
    ]);
    args.extend(extra_game);

    // On Windows, prefer sibling `java.exe` with CREATE_NO_WINDOW so JVM fatal errors
    // (e.g. UnsupportedClassVersionError) are captured into Axis logs instead of swallowed by javaw.exe.
    let effective_java = {
        let p = PathBuf::from(&req.java_path);
        if cfg!(target_os = "windows")
            && p.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.eq_ignore_ascii_case("javaw.exe"))
        {
            let sibling_java = p.with_file_name("java.exe");
            if sibling_java.exists() {
                sibling_java.to_string_lossy().to_string()
            } else {
                req.java_path.clone()
            }
        } else {
            req.java_path.clone()
        }
    };

    let _ = app.emit(
        "game-log",
        GameLogEvent {
            instance_id: req.instance_id.clone(),
            level: "INFO".to_string(),
            thread: "Axis/Launch".to_string(),
            message: format!(
                "Java={} | MainClass={} | GameDir={}",
                effective_java,
                args.iter()
                    .skip_while(|a| *a != "-cp")
                    .nth(2)
                    .map(|s| s.as_str())
                    .unwrap_or("?"),
                game_dir.display()
            ),
        },
    );

    let mut cmd = Command::new(&effective_java);
    cmd.args(&args)
        .current_dir(&game_dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("拉起 Java 进程失败 ({effective_java}): {e}"))?;

    let pid = child.id().unwrap_or(0);
    if pid > 0 {
        if let Ok(mut map) = RUNNING_PIDS.lock() {
            map.insert(req.instance_id.clone(), pid);
        }
    }

    let inst_id = req.instance_id.clone();

    if let Some(stdout) = child.stdout.take() {
        let app_clone = app.clone();
        let id_clone = inst_id.clone();
        let secret = access_token_for_redact.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let safe_line = redact_secret(&line, &secret);
                let level = if safe_line.contains("ERROR") || safe_line.contains("Exception") {
                    "ERROR"
                } else if safe_line.contains("WARN") {
                    "WARN"
                } else {
                    "INFO"
                };
                let _ = app_clone.emit(
                    "game-log",
                    GameLogEvent {
                        instance_id: id_clone.clone(),
                        level: level.to_string(),
                        thread: "Game/STDOUT".to_string(),
                        message: safe_line,
                    },
                );
            }
        });
    }

    if let Some(stderr) = child.stderr.take() {
        let app_clone = app.clone();
        let id_clone = inst_id.clone();
        let secret = access_token_for_redact;
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let safe_line = redact_secret(&line, &secret);
                let _ = app_clone.emit(
                    "game-log",
                    GameLogEvent {
                        instance_id: id_clone.clone(),
                        level: "ERROR".to_string(),
                        thread: "Game/STDERR".to_string(),
                        message: safe_line,
                    },
                );
            }
        });
    }

    let app_exit = app.clone();
    let id_exit = inst_id;
    tokio::spawn(async move {
        let status_code = match child.wait().await {
            Ok(s) => s.code().unwrap_or(0),
            Err(_) => -1,
        };
        if let Ok(mut map) = RUNNING_PIDS.lock() {
            map.remove(&id_exit);
        }
        let _ = app_exit.emit(
            "game-exited",
            serde_json::json!({
                "instance_id": id_exit,
                "exit_code": status_code
            }),
        );
    });

    Ok(pid)
}

/// Force-terminate a running Minecraft instance process by recorded PID.
pub fn stop_minecraft_instance(instance_id: &str) -> Result<bool, String> {
    let pid = RUNNING_PIDS
        .lock()
        .ok()
        .and_then(|mut map| map.remove(instance_id));

    let Some(pid) = pid else {
        return Ok(false);
    };

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/F", "/T"])
            .output()
            .map_err(|e| format!("终止进程失败: {e}"))?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        std::process::Command::new("kill")
            .args(["-9", &pid.to_string()])
            .output()
            .map_err(|e| format!("终止进程失败: {e}"))?;
    }

    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_instance_id_against_path_traversal() {
        let dir = resolve_instance_game_dir("../../etc", None);
        let dir_str = dir.to_string_lossy();
        assert!(dir_str.contains(".lumina"));
        assert!(!dir_str.contains(".."));
    }

    #[test]
    fn redacts_access_token_in_game_logs() {
        let token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secret";
        let line = format!("Launching with --accessToken {token} --userType msa");
        let safe = redact_secret(&line, token);
        assert!(!safe.contains(token));
        assert!(safe.contains("[REDACTED]"));
        assert_eq!(redact_secret("offline mode", "offline"), "offline mode");
    }

    #[test]
    fn writes_default_game_language_only_on_first_launch() {
        let tmp = std::env::temp_dir().join(format!("axis-lang-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();

        ensure_default_game_language(&tmp, Some("zh_cn"));
        let content = std::fs::read_to_string(tmp.join("options.txt")).unwrap();
        assert_eq!(content, "lang:zh_cn\n");

        // Second call must NOT overwrite existing options.txt
        ensure_default_game_language(&tmp, Some("en_us"));
        let content_after = std::fs::read_to_string(tmp.join("options.txt")).unwrap();
        assert_eq!(content_after, "lang:zh_cn\n");

        let _ = std::fs::remove_dir_all(&tmp);
    }
}
