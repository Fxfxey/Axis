use crate::downloader::{download_verified_file, download_verified_file_quiet, DOWNLOAD_CLIENT};
use crate::install::{has_missing_version_files, install_minecraft_version};
use crate::java::scan_local_javas;
use crate::launcher::get_lumina_root;
use crate::mirrors::rewrite_url;
use crate::models::DownloadProgressEvent;
use futures_util::stream::{self, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha1::{Digest, Sha1};
use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::fs;
use tokio::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LoaderInstallResult {
    pub profile_id: String,
    pub mc_version: String,
    pub loader: String,
    pub loader_version: String,
    pub message: String,
}

/// Convert Maven coordinate `group:artifact:version[:classifier][@ext]` to relative path.
pub fn maven_coord_to_rel_path(coord: &str) -> Option<String> {
    let trimmed = coord.trim().trim_start_matches('[').trim_end_matches(']');
    let (main_part, ext) = match trimmed.split_once('@') {
        Some((m, e)) => (m, e),
        None => (trimmed, "jar"),
    };
    let parts: Vec<&str> = main_part.split(':').collect();
    if parts.len() < 3 {
        return None;
    }
    let group_path = parts[0].replace('.', "/");
    let artifact = parts[1];
    let version = parts[2];
    if parts.len() >= 4 && !parts[3].is_empty() {
        let classifier = parts[3];
        Some(format!(
            "{group_path}/{artifact}/{version}/{artifact}-{version}-{classifier}.{ext}"
        ))
    } else {
        Some(format!(
            "{group_path}/{artifact}/{version}/{artifact}-{version}.{ext}"
        ))
    }
}

async fn fetch_text_with_fallback(primary: &str, fallback: Option<&str>) -> Result<String, String> {
    if let Ok(resp) = DOWNLOAD_CLIENT
        .get(primary)
        .timeout(Duration::from_secs(20))
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(txt) = resp.text().await {
                return Ok(txt);
            }
        }
    }
    if let Some(fb) = fallback {
        let resp = DOWNLOAD_CLIENT
            .get(fb)
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .map_err(|e| format!("网络请求失败 ({fb}): {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("HTTP {} ({fb})", resp.status()));
        }
        return resp.text().await.map_err(|e| format!("读取响应失败: {e}"));
    }
    Err(format!("请求失败: {primary}"))
}

fn neoforge_prefix_for_mc(mc_version: &str) -> Option<String> {
    // 1.20.2 -> 20.2., 1.21 -> 21.0., 1.21.1 -> 21.1., 1.21.4 -> 21.4.
    let parts: Vec<&str> = mc_version.split('.').collect();
    if parts.len() < 2 || parts[0] != "1" {
        return None;
    }
    let minor = parts[1];
    let patch = parts.get(2).copied().unwrap_or("0");
    Some(format!("{minor}.{patch}."))
}

/// Fetch real available loader versions for Fabric, Quilt, NeoForge, and Forge.
pub async fn fetch_loader_versions(
    mc_version: &str,
    loader: &str,
    mirror: &str,
) -> Result<Vec<String>, String> {
    match loader {
        "Fabric" => {
            let official = format!("https://meta.fabricmc.net/v2/versions/loader/{mc_version}");
            let primary = rewrite_url(&official, mirror);
            let txt = fetch_text_with_fallback(&primary, Some(&official)).await?;
            let val: Value = serde_json::from_str(&txt).map_err(|e| format!("解析 Fabric 版本失败: {e}"))?;
            let list = val
                .as_array()
                .map(|arr| {
                    arr.iter()
                        .filter_map(|item| item.pointer("/loader/version").and_then(|v| v.as_str()))
                        .map(|s| s.to_string())
                        .take(30)
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            Ok(list)
        }
        "Quilt" => {
            let official = format!("https://meta.quiltmc.org/v3/versions/loader/{mc_version}");
            let txt = fetch_text_with_fallback(&official, None).await?;
            let val: Value = serde_json::from_str(&txt).map_err(|e| format!("解析 Quilt 版本失败: {e}"))?;
            let list = val
                .as_array()
                .map(|arr| {
                    arr.iter()
                        .filter_map(|item| item.pointer("/loader/version").and_then(|v| v.as_str()))
                        .map(|s| s.to_string())
                        .take(30)
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            Ok(list)
        }
        "NeoForge" => {
            if mirror == "BMCLAPI" {
                let bmcl = format!("https://bmclapi2.bangbang93.com/neoforge/list/{mc_version}");
                if let Ok(txt) = fetch_text_with_fallback(&bmcl, None).await {
                    if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                        if let Some(arr) = val.as_array() {
                            let mut vers: Vec<String> = arr
                                .iter()
                                .filter_map(|item| item.get("version").and_then(|v| v.as_str()))
                                .map(|s| s.to_string())
                                .collect();
                            vers.reverse();
                            vers.truncate(30);
                            if !vers.is_empty() {
                                return Ok(vers);
                            }
                        }
                    }
                }
            }

            if mc_version == "1.20.1" {
                let url = "https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/forge";
                let txt = fetch_text_with_fallback(url, None).await?;
                let val: Value = serde_json::from_str(&txt).map_err(|e| format!("解析 NeoForge 版本失败: {e}"))?;
                let mut vers: Vec<String> = val
                    .get("versions")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|v| v.as_str())
                            .filter(|s| s.starts_with("1.20.1-"))
                            .map(|s| s.to_string())
                            .collect()
                    })
                    .unwrap_or_default();
                vers.reverse();
                vers.truncate(30);
                return Ok(vers);
            }

            let prefix = neoforge_prefix_for_mc(mc_version)
                .ok_or_else(|| format!("NeoForge 不支持版本 {mc_version}"))?;
            let url = "https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge";
            let txt = fetch_text_with_fallback(url, None).await?;
            let val: Value = serde_json::from_str(&txt).map_err(|e| format!("解析 NeoForge 版本失败: {e}"))?;
            let mut vers: Vec<String> = val
                .get("versions")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| v.as_str())
                        .filter(|s| s.starts_with(&prefix))
                        .map(|s| s.to_string())
                        .collect()
                })
                .unwrap_or_default();
            vers.reverse();
            vers.truncate(30);
            Ok(vers)
        }
        "Forge" => {
            if mirror == "BMCLAPI" {
                let bmcl = format!("https://bmclapi2.bangbang93.com/forge/minecraft/{mc_version}");
                if let Ok(txt) = fetch_text_with_fallback(&bmcl, None).await {
                    if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                        if let Some(arr) = val.as_array() {
                            let mut vers: Vec<String> = arr
                                .iter()
                                .filter_map(|item| item.get("version").and_then(|v| v.as_str()))
                                .map(|s| s.to_string())
                                .collect();
                            vers.reverse();
                            vers.truncate(30);
                            if !vers.is_empty() {
                                return Ok(vers);
                            }
                        }
                    }
                }
            }

            // Fallback: official Forge promotions_slim.json
            let promo_url = "https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json";
            let txt = fetch_text_with_fallback(promo_url, None).await?;
            let val: Value = serde_json::from_str(&txt).map_err(|e| format!("解析 Forge 版本失败: {e}"))?;
            let mut vers = Vec::new();
            if let Some(promos) = val.get("promos").and_then(|p| p.as_object()) {
                for suffix in ["recommended", "latest"] {
                    let key = format!("{mc_version}-{suffix}");
                    if let Some(v) = promos.get(&key).and_then(|s| s.as_str()) {
                        let s = v.to_string();
                        if !vers.contains(&s) {
                            vers.push(s);
                        }
                    }
                }
            }
            Ok(vers)
        }
        _ => Ok(Vec::new()),
    }
}

fn emit_progress(app: &AppHandle, task_id: &str, title: &str, progress: u8, status: &str) {
    let _ = app.emit(
        "download-progress",
        DownloadProgressEvent {
            task_id: task_id.to_string(),
            title: title.to_string(),
            subtitle: Some(if status == "completed" {
                "安装完成".to_string()
            } else {
                title.to_string()
            }),
            progress,
            speed_mbps: 0.0,
            status: status.to_string(),
        },
    );
}

async fn download_library_list(
    app: &AppHandle,
    task_id: &str,
    label_prefix: &str,
    libs: Vec<(String, PathBuf, Option<String>)>,
    mirror: &str,
) -> Result<(), String> {
    let mut seen = std::collections::HashSet::new();
    let unique: Vec<(String, PathBuf, Option<String>)> = libs
        .into_iter()
        .filter(|(_, dest, _)| seen.insert(dest.clone()))
        .collect();

    let total = unique.len();
    if total == 0 {
        return Ok(());
    }

    let done_counter = Arc::new(AtomicUsize::new(0));
    let bytes_counter = Arc::new(AtomicU64::new(0));
    let last_emit = Arc::new(StdMutex::new(Instant::now()));
    let start = Instant::now();
    let app_ref = app.clone();
    let mirror_owned = mirror.to_string();
    let tid = task_id.to_string();
    let prefix = label_prefix.to_string();

    let _ = app.emit(
        "download-progress",
        DownloadProgressEvent {
            task_id: tid.clone(),
            title: prefix.clone(),
            subtitle: Some(format!("正在下载依赖库 (0/{total})")),
            progress: 15,
            speed_mbps: 0.0,
            status: "downloading".to_string(),
        },
    );

    let results: Vec<Result<(), String>> = stream::iter(unique)
        .map(|(url, dest, sha1)| {
            let app_c = app_ref.clone();
            let mir_c = mirror_owned.clone();
            let tid_c = tid.clone();
            let pref_c = prefix.clone();
            let done_c = done_counter.clone();
            let bytes_c = bytes_counter.clone();
            let emit_c = last_emit.clone();
            async move {
                let dl_bytes =
                    download_verified_file_quiet(&url, &dest, sha1.as_deref(), &mir_c).await?;
                bytes_c.fetch_add(dl_bytes, Ordering::Relaxed);
                let done = done_c.fetch_add(1, Ordering::Relaxed) + 1;
                let should_emit = if done == total {
                    true
                } else if let Ok(mut guard) = emit_c.lock() {
                    if guard.elapsed() >= Duration::from_millis(120) {
                        *guard = Instant::now();
                        true
                    } else {
                        false
                    }
                } else {
                    false
                };
                if should_emit {
                    let elapsed = start.elapsed().as_secs_f64().max(0.05);
                    let speed = (bytes_c.load(Ordering::Relaxed) as f64 / 1_048_576.0) / elapsed;
                    let pct = (15.0 + (done as f64 / total as f64) * 80.0).min(95.0) as u8;
                    let _ = app_c.emit(
                        "download-progress",
                        DownloadProgressEvent {
                            task_id: tid_c,
                            title: pref_c,
                            subtitle: Some(format!("正在下载依赖库 ({done}/{total})")),
                            progress: pct,
                            speed_mbps: speed,
                            status: "downloading".to_string(),
                        },
                    );
                }
                Ok(())
            }
        })
        .buffer_unordered(12)
        .collect()
        .await;

    let mut errors = Vec::new();
    for r in results {
        if let Err(e) = r {
            errors.push(e);
        }
    }
    if !errors.is_empty() {
        return Err(format!(
            "有 {} 个加载器依赖库下载失败（首个错误：{}）",
            errors.len(),
            errors[0]
        ));
    }
    Ok(())
}

/// Pure-Rust Fabric / Quilt installation via Meta Profile JSON.
async fn install_fabric_or_quilt(
    app: &AppHandle,
    mc_version: &str,
    loader: &str,
    loader_version: &str,
    mirror: &str,
) -> Result<LoaderInstallResult, String> {
    let task_id = format!("loader-{loader}-{mc_version}");
    emit_progress(
        app,
        &task_id,
        &format!("拉取 {loader} {loader_version} Profile JSON..."),
        10,
        "downloading",
    );

    let official_profile_url = if loader == "Fabric" {
        format!(
            "https://meta.fabricmc.net/v2/versions/loader/{mc_version}/{loader_version}/profile/json"
        )
    } else {
        format!(
            "https://meta.quiltmc.org/v3/versions/loader/{mc_version}/{loader_version}/profile/json"
        )
    };
    let primary_url = rewrite_url(&official_profile_url, mirror);
    let profile_text =
        fetch_text_with_fallback(&primary_url, Some(&official_profile_url)).await?;
    let profile_val: Value =
        serde_json::from_str(&profile_text).map_err(|e| format!("解析 {loader} Profile 失败: {e}"))?;

    let profile_id = profile_val
        .get("id")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("{}-{loader_version}-{mc_version}", loader.to_lowercase()));

    let root = get_lumina_root();
    let ver_dir = root.join("versions").join(&profile_id);
    fs::create_dir_all(&ver_dir)
        .await
        .map_err(|e| format!("创建版本目录失败: {e}"))?;
    fs::write(ver_dir.join(format!("{profile_id}.json")), &profile_text)
        .await
        .map_err(|e| format!("写入加载器 Profile JSON 失败: {e}"))?;

    // Collect all Maven libraries from profile JSON
    let libraries_root = root.join("libraries");
    let default_repo = if loader == "Fabric" {
        "https://maven.fabricmc.net/"
    } else {
        "https://maven.quiltmc.org/repository/release/"
    };

    let mut lib_tasks: Vec<(String, PathBuf, Option<String>)> = Vec::new();
    if let Some(libs) = profile_val.get("libraries").and_then(|l| l.as_array()) {
        for lib in libs {
            if let Some(artifact) = lib.pointer("/downloads/artifact") {
                if let (Some(url), Some(path)) = (
                    artifact.get("url").and_then(|u| u.as_str()),
                    artifact.get("path").and_then(|p| p.as_str()),
                ) {
                    if !url.is_empty() {
                        let sha1 = artifact
                            .get("sha1")
                            .and_then(|s| s.as_str())
                            .map(|s| s.to_string());
                        lib_tasks.push((url.to_string(), libraries_root.join(path), sha1));
                        continue;
                    }
                }
            }
            if let Some(name) = lib.get("name").and_then(|n| n.as_str()) {
                if let Some(rel) = maven_coord_to_rel_path(name) {
                    let base = lib
                        .get("url")
                        .and_then(|u| u.as_str())
                        .filter(|u| !u.is_empty())
                        .unwrap_or(default_repo);
                    let base_slash = if base.ends_with('/') {
                        base.to_string()
                    } else {
                        format!("{base}/")
                    };
                    let full_url = format!("{base_slash}{rel}");
                    let sha1 = lib.get("sha1").and_then(|s| s.as_str()).map(|s| s.to_string());
                    lib_tasks.push((full_url, libraries_root.join(&rel), sha1));
                }
            }
        }
    }

    download_library_list(
        app,
        &task_id,
        &format!("下载 {loader} 依赖库"),
        lib_tasks,
        mirror,
    )
    .await?;

    emit_progress(
        app,
        &task_id,
        &format!("{loader} {loader_version} 安装完成"),
        100,
        "completed",
    );

    Ok(LoaderInstallResult {
        profile_id: profile_id.clone(),
        mc_version: mc_version.to_string(),
        loader: loader.to_string(),
        loader_version: loader_version.to_string(),
        message: format!("{loader} {loader_version} ({profile_id}) 已安装完成"),
    })
}

fn read_jar_manifest_main_class(jar_path: &Path) -> Result<String, String> {
    let file = std::fs::File::open(jar_path)
        .map_err(|e| format!("打开处理器 JAR 失败 ({}): {e}", jar_path.display()))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| format!("解析处理器 JAR 失败 ({}): {e}", jar_path.display()))?;
    let mut manifest = archive
        .by_name("META-INF/MANIFEST.MF")
        .map_err(|e| format!("处理器缺少 MANIFEST.MF: {e}"))?;
    let mut content = String::new();
    manifest
        .read_to_string(&mut content)
        .map_err(|e| format!("读取 MANIFEST.MF 失败: {e}"))?;

    for line in content.lines() {
        if let Some(rest) = line.strip_prefix("Main-Class:") {
            return Ok(rest.trim().to_string());
        }
    }
    Err(format!("未在 {} 中找到 Main-Class", jar_path.display()))
}

fn verify_file_sha1_sync(path: &Path, expected: &str) -> bool {
    let Ok(bytes) = std::fs::read(path) else {
        return false;
    };
    let mut hasher = Sha1::new();
    hasher.update(&bytes);
    let actual = hex::encode(hasher.finalize());
    actual.eq_ignore_ascii_case(expected.trim_matches('\''))
}

fn substitute_processor_arg(
    raw: &str,
    data_map: &HashMap<String, String>,
    libraries_root: &Path,
) -> String {
    // Bracketed Maven coordinate `[group:artifact:version...]`
    if raw.starts_with('[') && raw.ends_with(']') {
        if let Some(rel) = maven_coord_to_rel_path(raw) {
            return libraries_root
                .join(rel.replace('/', std::path::MAIN_SEPARATOR_STR))
                .to_string_lossy()
                .to_string();
        }
    }
    // Single-quoted literal
    if raw.starts_with('\'') && raw.ends_with('\'') && raw.len() >= 2 {
        return raw[1..raw.len() - 1].to_string();
    }
    // `{VAR}` interpolation
    let mut out = raw.to_string();
    for (k, v) in data_map {
        let placeholder = format!("{{{k}}}");
        if out.contains(&placeholder) {
            out = out.replace(&placeholder, v);
        }
    }
    out
}

fn pick_best_java(preferred_java: Option<&str>, mc_version: &str) -> Result<String, String> {
    if let Some(p) = preferred_java {
        let trimmed = p.trim();
        if !trimmed.is_empty() && Path::new(trimmed).exists() {
            return Ok(trimmed.to_string());
        }
    }
    let javas = scan_local_javas();
    let need_java21 = mc_version.starts_with("1.21")
        || mc_version.starts_with("1.20.5")
        || mc_version.starts_with("1.20.6");
    if need_java21 {
        if let Some(j) = javas.iter().find(|j| j.installed && j.major >= 21) {
            return Ok(j.path.clone());
        }
    }
    if let Some(j) = javas.iter().find(|j| j.installed && j.major >= 17) {
        return Ok(j.path.clone());
    }
    if let Some(j) = javas.iter().find(|j| j.installed) {
        return Ok(j.path.clone());
    }
    Err("未检测到本机 Java 运行时，请先安装 Java 17 / Java 21 后重试".to_string())
}

fn collect_installer_libraries(
    meta: &Value,
    libraries_root: &Path,
    default_maven: &str,
    out: &mut Vec<(String, PathBuf, Option<String>)>,
) {
    let Some(libs) = meta.get("libraries").and_then(|l| l.as_array()) else {
        return;
    };
    for lib in libs {
        if let Some(artifact) = lib.pointer("/downloads/artifact") {
            let url = artifact.get("url").and_then(|u| u.as_str()).unwrap_or("");
            let path = artifact.get("path").and_then(|p| p.as_str()).unwrap_or("");
            let sha1 = artifact
                .get("sha1")
                .and_then(|s| s.as_str())
                .map(|s| s.to_string());
            if !url.is_empty() && !path.is_empty() {
                let dest = libraries_root.join(path.replace('/', std::path::MAIN_SEPARATOR_STR));
                out.push((url.to_string(), dest, sha1));
                continue;
            }
        }
        // Fallback: construct URL from `name` if not already present on disk
        if let Some(name) = lib.get("name").and_then(|n| n.as_str()) {
            if let Some(rel) = maven_coord_to_rel_path(name) {
                let dest = libraries_root.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
                if !dest.exists() {
                    let base = lib
                        .get("url")
                        .and_then(|u| u.as_str())
                        .filter(|u| !u.is_empty())
                        .unwrap_or(default_maven);
                    let base_slash = if base.ends_with('/') {
                        base.to_string()
                    } else {
                        format!("{base}/")
                    };
                    out.push((format!("{base_slash}{rel}"), dest, None));
                }
            }
        }
    }
}

/// Headless NeoForge / Forge (1.20.1+) installer via official Installer JAR + `install_profile.json` processors.
async fn install_forge_or_neoforge(
    app: &AppHandle,
    mc_version: &str,
    loader: &str,
    loader_version: &str,
    mirror: &str,
    preferred_java: Option<&str>,
) -> Result<LoaderInstallResult, String> {
    let task_id = format!("loader-{loader}-{mc_version}");
    let root = get_lumina_root();
    let libraries_root = root.join("libraries");
    let installers_dir = root.join("cache").join("installers");
    fs::create_dir_all(&installers_dir)
        .await
        .map_err(|e| format!("创建安装器缓存目录失败: {e}"))?;

    let (installer_url, installer_filename, default_maven) = if loader == "NeoForge" {
        if mc_version == "1.20.1" || loader_version.starts_with("1.20.1-") {
            let full = if loader_version.starts_with("1.20.1-") {
                loader_version.to_string()
            } else {
                format!("1.20.1-{loader_version}")
            };
            (
                format!("https://maven.neoforged.net/releases/net/neoforged/forge/{full}/forge-{full}-installer.jar"),
                format!("neoforge-legacy-{full}-installer.jar"),
                "https://maven.neoforged.net/releases/",
            )
        } else {
            (
                format!("https://maven.neoforged.net/releases/net/neoforged/neoforge/{loader_version}/neoforge-{loader_version}-installer.jar"),
                format!("neoforge-{loader_version}-installer.jar"),
                "https://maven.neoforged.net/releases/",
            )
        }
    } else {
        let full = if loader_version.starts_with(&format!("{mc_version}-")) {
            loader_version.to_string()
        } else {
            format!("{mc_version}-{loader_version}")
        };
        (
            format!("https://maven.minecraftforge.net/net/minecraftforge/forge/{full}/forge-{full}-installer.jar"),
            format!("forge-{full}-installer.jar"),
            "https://maven.minecraftforge.net/",
        )
    };

    let installer_path = installers_dir.join(&installer_filename);
    download_verified_file(
        app,
        &task_id,
        &format!("下载 {loader} {loader_version} 官方安装器"),
        &installer_url,
        &installer_path,
        None,
        mirror,
    )
    .await?;

    emit_progress(
        app,
        &task_id,
        &format!("解包 {loader} 安装配置与内嵌库..."),
        25,
        "downloading",
    );

    // Extract install_profile.json, version.json, bundled maven/* files, and /data/* files in blocking task
    let installer_clone = installer_path.clone();
    let libraries_clone = libraries_root.clone();
    let data_extract_dir = installers_dir.join(format!(
        "{}-{loader_version}-data",
        loader.to_lowercase()
    ));
    let data_extract_clone = data_extract_dir.clone();

    let (install_profile, version_json, version_json_raw) = tokio::task::spawn_blocking(move || {
        let file = std::fs::File::open(&installer_clone)
            .map_err(|e| format!("打开安装器 JAR 失败: {e}"))?;
        let mut archive =
            zip::ZipArchive::new(file).map_err(|e| format!("解析安装器 ZIP 失败: {e}"))?;

        let mut profile_str = String::new();
        archive
            .by_name("install_profile.json")
            .map_err(|e| format!("安装器缺少 install_profile.json: {e}"))?
            .read_to_string(&mut profile_str)
            .map_err(|e| format!("读取 install_profile.json 失败: {e}"))?;

        let mut version_str = String::new();
        archive
            .by_name("version.json")
            .map_err(|e| format!("安装器缺少 version.json: {e}"))?
            .read_to_string(&mut version_str)
            .map_err(|e| format!("读取 version.json 失败: {e}"))?;

        // Extract bundled `maven/...` and `data/...` entries with Zip Slip protection
        for i in 0..archive.len() {
            if let Ok(mut entry) = archive.by_index(i) {
                let name = entry.name().to_string();
                if entry.is_dir() || name.contains("..") || name.starts_with('/') || name.starts_with('\\') || name.contains(':') {
                    continue;
                }
                if let Some(rel) = name.strip_prefix("maven/") {
                    let dest = libraries_clone.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
                    if let Some(parent) = dest.parent() {
                        std::fs::create_dir_all(parent).map_err(|e| format!("创建内嵌库目录失败: {e}"))?;
                    }
                    let mut buf = Vec::new();
                    entry.read_to_end(&mut buf).map_err(|e| format!("读取内嵌库失败 ({name}): {e}"))?;
                    std::fs::write(&dest, &buf).map_err(|e| format!("写入内嵌库失败 ({name}): {e}"))?;
                } else if name.starts_with("data/") {
                    let dest = data_extract_clone.join(name.replace('/', std::path::MAIN_SEPARATOR_STR));
                    if let Some(parent) = dest.parent() {
                        std::fs::create_dir_all(parent).map_err(|e| format!("创建安装数据目录失败: {e}"))?;
                    }
                    let mut buf = Vec::new();
                    entry.read_to_end(&mut buf).map_err(|e| format!("读取安装数据失败 ({name}): {e}"))?;
                    std::fs::write(&dest, &buf).map_err(|e| format!("写入安装数据失败 ({name}): {e}"))?;
                }
            }
        }

        let ip: Value = serde_json::from_str(&profile_str)
            .map_err(|e| format!("解析 install_profile.json 失败: {e}"))?;
        let vj: Value = serde_json::from_str(&version_str)
            .map_err(|e| format!("解析 version.json 失败: {e}"))?;
        Ok::<(Value, Value, String), String>((ip, vj, version_str))
    })
    .await
    .map_err(|e| format!("解包线程异常: {e}"))??;

    let profile_id = version_json
        .get("id")
        .and_then(|v| v.as_str())
        .or_else(|| install_profile.get("version").and_then(|v| v.as_str()))
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("{mc_version}-{}-{loader_version}", loader.to_lowercase()));

    // Write version JSON to .lumina/versions/<profile_id>/<profile_id>.json
    let ver_dir = root.join("versions").join(&profile_id);
    fs::create_dir_all(&ver_dir)
        .await
        .map_err(|e| format!("创建版本目录失败: {e}"))?;
    fs::write(ver_dir.join(format!("{profile_id}.json")), &version_json_raw)
        .await
        .map_err(|e| format!("写入版本 JSON 失败: {e}"))?;

    // Collect & concurrently download all required libraries from install_profile.json and version.json
    let mut lib_tasks = Vec::new();
    collect_installer_libraries(&install_profile, &libraries_root, default_maven, &mut lib_tasks);
    collect_installer_libraries(&version_json, &libraries_root, default_maven, &mut lib_tasks);

    download_library_list(
        app,
        &task_id,
        &format!("下载 {loader} 依赖库与处理器"),
        lib_tasks,
        mirror,
    )
    .await?;

    // Build data substitution map for processors
    let mc_jar = root
        .join("versions")
        .join(mc_version)
        .join(format!("{mc_version}.jar"));
    let mut data_map: HashMap<String, String> = HashMap::new();
    data_map.insert("SIDE".to_string(), "client".to_string());
    data_map.insert("MINECRAFT_JAR".to_string(), mc_jar.to_string_lossy().to_string());
    data_map.insert("MINECRAFT_VERSION".to_string(), mc_version.to_string());
    data_map.insert("ROOT".to_string(), root.to_string_lossy().to_string());
    data_map.insert("INSTALLER".to_string(), installer_path.to_string_lossy().to_string());
    data_map.insert("LIBRARY_DIR".to_string(), libraries_root.to_string_lossy().to_string());

    if let Some(data_obj) = install_profile.get("data").and_then(|d| d.as_object()) {
        for (k, v) in data_obj {
            if let Some(client_val) = v.get("client").and_then(|c| c.as_str()) {
                let resolved = if client_val.starts_with('[') && client_val.ends_with(']') {
                    maven_coord_to_rel_path(client_val)
                        .map(|rel| {
                            libraries_root
                                .join(rel.replace('/', std::path::MAIN_SEPARATOR_STR))
                                .to_string_lossy()
                                .to_string()
                        })
                        .unwrap_or_else(|| client_val.to_string())
                } else if let Some(stripped) = client_val.strip_prefix('/') {
                    data_extract_dir
                        .join(stripped.replace('/', std::path::MAIN_SEPARATOR_STR))
                        .to_string_lossy()
                        .to_string()
                } else if client_val.starts_with('\'') && client_val.ends_with('\'') && client_val.len() >= 2 {
                    client_val[1..client_val.len() - 1].to_string()
                } else {
                    client_val.to_string()
                };
                data_map.insert(k.clone(), resolved);
            }
        }
    }

    // Run client-side patch processors headlessly using local Java
    let java_bin = pick_best_java(preferred_java, mc_version)?;
    let sep = if cfg!(windows) { ";" } else { ":" };

    if let Some(processors) = install_profile.get("processors").and_then(|p| p.as_array()) {
        let client_procs: Vec<&Value> = processors
            .iter()
            .filter(|proc| {
                match proc.get("sides").and_then(|s| s.as_array()) {
                    Some(sides) => sides.iter().any(|s| s.as_str() == Some("client")),
                    None => true,
                }
            })
            .collect();

        let total_procs = client_procs.len();
        for (idx, proc) in client_procs.iter().enumerate() {
            // Skip processor if all declared outputs already exist and match SHA1
            if let Some(outputs) = proc.get("outputs").and_then(|o| o.as_object()) {
                if !outputs.is_empty() {
                    let all_valid = outputs.iter().all(|(out_k, expected_v)| {
                        let out_path_str = substitute_processor_arg(out_k, &data_map, &libraries_root);
                        let expected_sha = expected_v
                            .as_str()
                            .map(|s| substitute_processor_arg(s, &data_map, &libraries_root))
                            .unwrap_or_default();
                        let p = Path::new(&out_path_str);
                        p.exists() && (expected_sha.is_empty() || verify_file_sha1_sync(p, &expected_sha))
                    });
                    if all_valid {
                        continue;
                    }
                }
            }

            let pct = 60 + (((idx + 1) as f64 / total_procs.max(1) as f64) * 35.0) as u8;
            emit_progress(
                app,
                &task_id,
                &format!("执行 {loader} 补丁处理器 ({}/{total_procs})", idx + 1),
                pct.min(98),
                "downloading",
            );

            let jar_coord = proc
                .get("jar")
                .and_then(|j| j.as_str())
                .ok_or("处理器缺少 jar 字段")?;
            let jar_rel = maven_coord_to_rel_path(jar_coord)
                .ok_or_else(|| format!("无效处理器 Maven 坐标: {jar_coord}"))?;
            let jar_path = libraries_root.join(jar_rel.replace('/', std::path::MAIN_SEPARATOR_STR));

            let main_class = read_jar_manifest_main_class(&jar_path)?;

            let mut cp_list = vec![jar_path.to_string_lossy().to_string()];
            if let Some(cp_arr) = proc.get("classpath").and_then(|c| c.as_array()) {
                for item in cp_arr {
                    if let Some(coord) = item.as_str() {
                        if let Some(rel) = maven_coord_to_rel_path(coord) {
                            cp_list.push(
                                libraries_root
                                    .join(rel.replace('/', std::path::MAIN_SEPARATOR_STR))
                                    .to_string_lossy()
                                    .to_string(),
                            );
                        }
                    }
                }
            }

            let mut proc_args = vec![
                "-Djava.awt.headless=true".to_string(),
                "-cp".to_string(),
                cp_list.join(sep),
                main_class,
            ];
            if let Some(args_arr) = proc.get("args").and_then(|a| a.as_array()) {
                for a in args_arr {
                    if let Some(s) = a.as_str() {
                        proc_args.push(substitute_processor_arg(s, &data_map, &libraries_root));
                    }
                }
            }

            let output = Command::new(&java_bin)
                .args(&proc_args)
                .current_dir(&root)
                .output()
                .await
                .map_err(|e| format!("运行 {loader} 处理器失败: {e}"))?;

            if !output.status.success() {
                let stderr = String::from_utf8_lossy(&output.stderr);
                let stdout = String::from_utf8_lossy(&output.stdout);
                let tail = if !stderr.trim().is_empty() {
                    stderr.lines().rev().take(6).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join(" | ")
                } else {
                    stdout.lines().rev().take(6).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join(" | ")
                };
                return Err(format!(
                    "{loader} 补丁处理器 #{idx} 退出异常 ({}): {tail}",
                    output.status
                ));
            }
        }
    }

    emit_progress(
        app,
        &task_id,
        &format!("{loader} {loader_version} 安装完成"),
        100,
        "completed",
    );

    Ok(LoaderInstallResult {
        profile_id: profile_id.clone(),
        mc_version: mc_version.to_string(),
        loader: loader.to_string(),
        loader_version: loader_version.to_string(),
        message: format!("{loader} {loader_version} ({profile_id}) 已无头安装完成"),
    })
}

/// Unified entry point: install Vanilla MC first (if missing) and then install the selected modern Mod Loader.
pub async fn install_mod_loader(
    app: &AppHandle,
    mc_version: &str,
    loader: &str,
    loader_version: Option<&str>,
    mirror: &str,
    java_path: Option<&str>,
) -> Result<LoaderInstallResult, String> {
    // 1. Always ensure vanilla base Minecraft version is installed first
    if has_missing_version_files(mc_version) {
        install_minecraft_version(app, mc_version, mirror).await?;
    }

    if loader.eq_ignore_ascii_case("Vanilla") || loader.trim().is_empty() {
        return Ok(LoaderInstallResult {
            profile_id: mc_version.to_string(),
            mc_version: mc_version.to_string(),
            loader: "Vanilla".to_string(),
            loader_version: "-".to_string(),
            message: format!("Minecraft {mc_version} (Vanilla) 已就绪"),
        });
    }

    // 2. Resolve concrete loader version if "Latest" or empty
    let resolved_lv = match loader_version.map(|s| s.trim()) {
        Some(v) if !v.is_empty() && v != "-" && !v.eq_ignore_ascii_case("Latest") => v.to_string(),
        _ => {
            let list = fetch_loader_versions(mc_version, loader, mirror).await?;
            list.into_iter().next().ok_or_else(|| {
                format!("未找到适用于 Minecraft {mc_version} 的 {loader} 可用版本")
            })?
        }
    };

    match loader {
        "Fabric" | "Quilt" => {
            install_fabric_or_quilt(app, mc_version, loader, &resolved_lv, mirror).await
        }
        "NeoForge" | "Forge" => {
            install_forge_or_neoforge(app, mc_version, loader, &resolved_lv, mirror, java_path).await
        }
        other => Err(format!("暂未实现 {other} 自动安装，请先使用 Fabric / Quilt / NeoForge / Forge")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_standard_and_classifier_maven_coords() {
        assert_eq!(
            maven_coord_to_rel_path("net.fabricmc:fabric-loader:0.16.9").as_deref(),
            Some("net/fabricmc/fabric-loader/0.16.9/fabric-loader-0.16.9.jar")
        );
        assert_eq!(
            maven_coord_to_rel_path("[net.neoforged:neoforge:21.1.72:universal]").as_deref(),
            Some("net/neoforged/neoforge/21.1.72/neoforge-21.1.72-universal.jar")
        );
        assert_eq!(
            maven_coord_to_rel_path("de.oceanlabs.mcp:mcp_config:1.20.1-20230612@zip").as_deref(),
            Some("de/oceanlabs/mcp/mcp_config/1.20.1-20230612/mcp_config-1.20.1-20230612.zip")
        );
        assert!(maven_coord_to_rel_path("invalid-coord").is_none());
    }

    #[test]
    fn derives_neoforge_prefixes_for_mc_versions() {
        assert_eq!(neoforge_prefix_for_mc("1.21").as_deref(), Some("21.0."));
        assert_eq!(neoforge_prefix_for_mc("1.21.4").as_deref(), Some("21.4."));
        assert_eq!(neoforge_prefix_for_mc("1.20.4").as_deref(), Some("20.4."));
        assert!(neoforge_prefix_for_mc("26.1").is_none());
    }
}
