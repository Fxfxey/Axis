use crate::install::{has_missing_version_files, install_minecraft_version};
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

fn current_mojang_os() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

fn lib_allowed(lib: &Value) -> bool {
    let Some(rules) = lib.get("rules").and_then(|r| r.as_array()) else {
        return true;
    };
    let os_name = current_mojang_os();
    let mut allowed = false;
    for rule in rules {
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

/// Convert Maven coordinate `group:artifact:version[:classifier]` to relative path.
fn maven_name_to_path(name: &str) -> Option<String> {
    let parts: Vec<&str> = name.split(':').collect();
    if parts.len() < 3 {
        return None;
    }
    let group_path = parts[0].replace('.', "/");
    let artifact = parts[1];
    let version = parts[2];
    if parts.len() >= 4 {
        let classifier = parts[3];
        Some(format!(
            "{group_path}/{artifact}/{version}/{artifact}-{version}-{classifier}.jar"
        ))
    } else {
        Some(format!("{group_path}/{artifact}/{version}/{artifact}-{version}.jar"))
    }
}

fn collect_libs_from_array(libs: &[Value], libraries_root: &Path, cp_entries: &mut Vec<String>) {
    for lib in libs {
        if !lib_allowed(lib) {
            continue;
        }
        let rel = lib
            .pointer("/downloads/artifact/path")
            .and_then(|p| p.as_str())
            .map(|s| s.to_string())
            .or_else(|| lib.get("name").and_then(|n| n.as_str()).and_then(maven_name_to_path));

        if let Some(rel_path) = rel {
            let full = libraries_root.join(rel_path.replace('/', std::path::MAIN_SEPARATOR_STR));
            if full.exists() {
                let s = full.to_string_lossy().to_string();
                if !cp_entries.contains(&s) {
                    cp_entries.push(s);
                }
            }
        }
    }
}

/// Read version JSON (supporting standard Mojang AND HMCL/PCL `patches[]` format).
fn resolve_launch_metadata(
    version_dir: &Path,
    version_name: &str,
    libraries_root: &Path,
) -> (String, String, String, Vec<String>, Vec<String>) {
    let client_jar = version_dir.join(format!("{version_name}.jar"));
    let json_path = version_dir.join(format!("{version_name}.json"));

    let sep = if cfg!(windows) { ";" } else { ":" };
    let mut cp_entries: Vec<String> = Vec::new();
    let mut main_class = "net.minecraft.client.main.Main".to_string();
    let mut asset_index = version_name.to_string();
    let mut extra_jvm_args: Vec<String> = Vec::new();
    let mut extra_game_args: Vec<String> = Vec::new();

    if let Ok(text) = std::fs::read_to_string(&json_path) {
        if let Ok(meta) = serde_json::from_str::<Value>(&text) {
            if let Some(mc) = meta.get("mainClass").and_then(|v| v.as_str()) {
                main_class = mc.to_string();
            }
            if let Some(ai) = meta.pointer("/assetIndex/id").and_then(|v| v.as_str()) {
                asset_index = ai.to_string();
            }
            if let Some(libs) = meta.get("libraries").and_then(|l| l.as_array()) {
                collect_libs_from_array(libs, libraries_root, &mut cp_entries);
            }

            // Support HMCL / PCL `patches[]` format (e.g. BMC4, Forge/Fabric modpacks)
            if let Some(patches) = meta.get("patches").and_then(|p| p.as_array()) {
                for patch in patches {
                    if let Some(mc) = patch.get("mainClass").and_then(|v| v.as_str()) {
                        main_class = mc.to_string();
                    }
                    if let Some(ai) = patch.pointer("/assetIndex/id").and_then(|v| v.as_str()) {
                        asset_index = ai.to_string();
                    }
                    if let Some(libs) = patch.get("libraries").and_then(|l| l.as_array()) {
                        collect_libs_from_array(libs, libraries_root, &mut cp_entries);
                    }
                    if let Some(g_args) = patch.pointer("/arguments/game").and_then(|a| a.as_array()) {
                        const STANDARD_FLAGS: &[&str] = &[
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
                        let mut skip_next = false;
                        for arg in g_args {
                            if skip_next {
                                skip_next = false;
                                continue;
                            }
                            if let Some(s) = arg.as_str() {
                                if STANDARD_FLAGS.contains(&s) {
                                    skip_next = true;
                                    continue;
                                }
                                if s.contains("${") {
                                    continue;
                                }
                                extra_game_args.push(s.to_string());
                            }
                        }
                    }
                    if let Some(j_args) = patch.pointer("/arguments/jvm").and_then(|a| a.as_array()) {
                        let sep_str = if cfg!(windows) { ";" } else { ":" };
                        let lib_dir_str = libraries_root.to_string_lossy().to_string();
                        let mut skip_next = false;
                        for arg in j_args {
                            if skip_next {
                                skip_next = false;
                                continue;
                            }
                            if let Some(s) = arg.as_str() {
                                // Skip -cp / -classpath and its value (we supply our own unified -cp)
                                if s == "-cp" || s == "-classpath" {
                                    skip_next = true;
                                    continue;
                                }
                                if s.contains("${classpath}") || s.contains("${natives_directory}") {
                                    continue;
                                }
                                let replaced = s
                                    .replace("${library_directory}", &lib_dir_str)
                                    .replace("${classpath_separator}", sep_str)
                                    .replace("${version_name}", version_name)
                                    .replace("${launcher_name}", "Lumina")
                                    .replace("${launcher_version}", "0.2.0");
                                if !replaced.contains("${") {
                                    extra_jvm_args.push(replaced);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if client_jar.exists() {
        cp_entries.push(client_jar.to_string_lossy().to_string());
    }
    (
        cp_entries.join(sep),
        main_class,
        asset_index,
        extra_jvm_args,
        extra_game_args,
    )
}

/// Build full JVM arguments and spawn Minecraft (supports both Lumina isolated AND external HMCL/PCL instances).
pub async fn spawn_minecraft(app: AppHandle, req: LaunchRequest) -> Result<u32, String> {
    let root = get_lumina_root();

    // Determine whether this is an external imported `.minecraft/versions/<Name>` instance
    let external_ver_dir = req
        .external_dir_path
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(|s| PathBuf::from(s.replace('/', "\\")));

    let (game_dir, assets_dir, libraries_root, version_dir, version_name, natives_dir) =
        if let Some(ext_dir) = external_ver_dir {
            let ver_name = ext_dir
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| req.mc_version.clone());
            // ext_dir is `<dot_mc>\versions\<ver_name>` -> dot_mc is grandparent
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
                ext_dir,
                ver_name,
                nat_dir,
            )
        } else {
            // Managed Lumina isolated instance: ensure version files & ALL assets exist
            if has_missing_version_files(&req.mc_version) {
                let _ = app.emit(
                    "game-log",
                    GameLogEvent {
                        instance_id: req.instance_id.clone(),
                        level: "INFO".to_string(),
                        thread: "Lumina/PreCheck".to_string(),
                        message: format!(
                            "检测到 Minecraft {} 存在缺失的核心、依赖库或资产文件，正在自动补全...",
                            req.mc_version
                        ),
                    },
                );
                install_minecraft_version(&app, &req.mc_version, "BMCLAPI").await?;
            }
            let g_dir = root.join("instances").join(&req.instance_id);
            (
                g_dir.clone(),
                root.join("assets"),
                root.join("libraries"),
                root.join("versions").join(&req.mc_version),
                req.mc_version.clone(),
                g_dir.join("natives"),
            )
        };

    tokio::fs::create_dir_all(&game_dir)
        .await
        .map_err(|e| format!("初始化实例目录失败: {e}"))?;
    tokio::fs::create_dir_all(&natives_dir)
        .await
        .map_err(|e| format!("初始化 natives 目录失败: {e}"))?;

    let (classpath, main_class, asset_index, extra_jvm, extra_game) =
        resolve_launch_metadata(&version_dir, &version_name, &libraries_root);

    let mut args = vec![
        format!("-Xmx{}M", req.memory_mb),
        "-Xms512M".to_string(),
        "-XX:+UseG1GC".to_string(),
        "--enable-native-access=ALL-UNNAMED".to_string(),
        format!("-Djava.library.path={}", natives_dir.display()),
        "-Dminecraft.launcher.brand=Lumina".to_string(),
        "-Dminecraft.launcher.version=0.2.0".to_string(),
    ];
    args.extend(extra_jvm);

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

    let mut child = Command::new(&req.java_path)
        .args(&args)
        .current_dir(&game_dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("拉起 Java 进程失败 ({}): {e}", req.java_path))?;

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
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let level = if line.contains("ERROR") || line.contains("Exception") {
                    "ERROR"
                } else if line.contains("WARN") {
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
                        message: line,
                    },
                );
            }
        });
    }

    if let Some(stderr) = child.stderr.take() {
        let app_clone = app.clone();
        let id_clone = inst_id.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let _ = app_clone.emit(
                    "game-log",
                    GameLogEvent {
                        instance_id: id_clone.clone(),
                        level: "ERROR".to_string(),
                        thread: "Game/STDERR".to_string(),
                        message: line,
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
