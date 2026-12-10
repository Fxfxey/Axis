use crate::downloader::download_verified_file_quiet;
use crate::launcher::resolve_instance_game_dir;
use crate::loaders::install_mod_loader;
use crate::models::DownloadProgressEvent;
use futures_util::stream::{self, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModpackPreview {
    pub format: String, // "mrpack" | "curseforge"
    pub name: String,
    pub version_id: String,
    pub summary: String,
    pub mc_version: String,
    pub loader: String,
    pub loader_version: String,
    pub client_file_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModpackImportResult {
    pub instance_id: String,
    pub name: String,
    pub mc_version: String,
    pub loader: String,
    pub loader_version: String,
    pub downloaded_files: usize,
    pub overrides_extracted: usize,
    pub message: String,
}

#[derive(Debug, Clone)]
struct MrpackFileEntry {
    rel_path: String,
    downloads: Vec<String>,
    sha1: Option<String>,
}

/// Strict relative-path validator to prevent Zip Slip / path traversal attacks.
pub fn is_safe_rel_path(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.starts_with('/')
        || trimmed.starts_with('\\')
        || trimmed.contains(':')
        || trimmed.contains('\0')
    {
        return false;
    }
    for seg in trimmed.split(['/', '\\']) {
        if seg == ".." {
            return false;
        }
    }
    true
}

/// Map Modrinth `dependencies` object to `(mc_version, loader, loader_version)`.
pub fn parse_mrpack_dependencies(deps: &Value) -> Result<(String, String, String), String> {
    let mc_version = deps
        .get("minecraft")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "整合包缺少 minecraft 版本声明".to_string())?;

    if let Some(v) = deps.get("fabric-loader").and_then(|v| v.as_str()) {
        return Ok((mc_version, "Fabric".to_string(), v.to_string()));
    }
    if let Some(v) = deps.get("quilt-loader").and_then(|v| v.as_str()) {
        return Ok((mc_version, "Quilt".to_string(), v.to_string()));
    }
    if let Some(v) = deps.get("neoforge").and_then(|v| v.as_str()) {
        return Ok((mc_version, "NeoForge".to_string(), v.to_string()));
    }
    if let Some(v) = deps.get("forge").and_then(|v| v.as_str()) {
        return Ok((mc_version, "Forge".to_string(), v.to_string()));
    }

    Ok((mc_version, "Vanilla".to_string(), "-".to_string()))
}

/// Parse CurseForge `manifest.json` loader ID like `"forge-47.3.0"` or `"neoforge-21.1.72"`.
pub fn parse_curseforge_loader_id(raw_id: &str) -> (String, String) {
    let lower = raw_id.to_lowercase();
    if let Some(ver) = lower.strip_prefix("neoforge-") {
        return ("NeoForge".to_string(), ver.to_string());
    }
    if let Some(ver) = lower.strip_prefix("forge-") {
        return ("Forge".to_string(), ver.to_string());
    }
    if let Some(ver) = lower.strip_prefix("fabric-") {
        return ("Fabric".to_string(), ver.to_string());
    }
    if let Some(ver) = lower.strip_prefix("quilt-") {
        return ("Quilt".to_string(), ver.to_string());
    }
    ("Vanilla".to_string(), "-".to_string())
}

fn read_zip_string<R: Read + std::io::Seek>(
    archive: &mut zip::ZipArchive<R>,
    name: &str,
) -> Option<String> {
    let mut entry = archive.by_name(name).ok()?;
    let mut txt = String::new();
    entry.read_to_string(&mut txt).ok()?;
    Some(txt)
}

fn inspect_archive_reader<R: Read + std::io::Seek>(
    mut archive: zip::ZipArchive<R>,
    fallback_name: &str,
) -> Result<(ModpackPreview, Vec<MrpackFileEntry>, String), String> {
    // 1. Modrinth .mrpack (`modrinth.index.json`)
    if let Some(index_str) = read_zip_string(&mut archive, "modrinth.index.json") {
        let val: Value = serde_json::from_str(&index_str)
            .map_err(|e| format!("解析 modrinth.index.json 失败: {e}"))?;
        let deps = val
            .get("dependencies")
            .ok_or("modrinth.index.json 缺少 dependencies 字段")?;
        let (mc_version, loader, loader_version) = parse_mrpack_dependencies(deps)?;
        let name = val
            .get("name")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(fallback_name)
            .to_string();
        let version_id = val
            .get("versionId")
            .and_then(|v| v.as_str())
            .unwrap_or("1.0.0")
            .to_string();
        let summary = val
            .get("summary")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        let mut files = Vec::new();
        if let Some(arr) = val.get("files").and_then(|f| f.as_array()) {
            for item in arr {
                // Skip server-only files (`env.client == "unsupported"`)
                if item.pointer("/env/client").and_then(|v| v.as_str()) == Some("unsupported") {
                    continue;
                }
                let Some(rel_path) = item.get("path").and_then(|p| p.as_str()) else {
                    continue;
                };
                if !is_safe_rel_path(rel_path) {
                    return Err(format!("整合包包含非法文件路径: {rel_path}"));
                }
                let downloads: Vec<String> = item
                    .get("downloads")
                    .and_then(|d| d.as_array())
                    .map(|a| {
                        a.iter()
                            .filter_map(|u| u.as_str().map(|s| s.to_string()))
                            .filter(|u| u.starts_with("http://") || u.starts_with("https://"))
                            .collect()
                    })
                    .unwrap_or_default();
                if downloads.is_empty() {
                    continue;
                }
                let sha1 = item
                    .pointer("/hashes/sha1")
                    .and_then(|s| s.as_str())
                    .map(|s| s.to_string());
                files.push(MrpackFileEntry {
                    rel_path: rel_path.to_string(),
                    downloads,
                    sha1,
                });
            }
        }

        let preview = ModpackPreview {
            format: "mrpack".to_string(),
            name,
            version_id,
            summary,
            mc_version,
            loader,
            loader_version,
            client_file_count: files.len(),
        };
        return Ok((preview, files, "overrides".to_string()));
    }

    // 2. CurseForge `.zip` (`manifest.json`)
    if let Some(manifest_str) = read_zip_string(&mut archive, "manifest.json") {
        let val: Value = serde_json::from_str(&manifest_str)
            .map_err(|e| format!("解析 CurseForge manifest.json 失败: {e}"))?;
        let mc_version = val
            .pointer("/minecraft/version")
            .and_then(|v| v.as_str())
            .ok_or("manifest.json 缺少 minecraft.version 字段")?
            .to_string();
        let primary_loader_id = val
            .pointer("/minecraft/modLoaders")
            .and_then(|a| a.as_array())
            .and_then(|arr| {
                arr.iter()
                    .find(|m| m.get("primary").and_then(|p| p.as_bool()) == Some(true))
                    .or_else(|| arr.first())
            })
            .and_then(|m| m.get("id").and_then(|s| s.as_str()))
            .unwrap_or("");
        let (loader, loader_version) = parse_curseforge_loader_id(primary_loader_id);
        let name = val
            .get("name")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(fallback_name)
            .to_string();
        let version_id = val
            .get("version")
            .and_then(|v| v.as_str())
            .unwrap_or("1.0")
            .to_string();
        let overrides_dir = val
            .get("overrides")
            .and_then(|v| v.as_str())
            .unwrap_or("overrides")
            .trim_matches('/')
            .to_string();
        let file_count = val
            .get("files")
            .and_then(|f| f.as_array())
            .map(|a| a.len())
            .unwrap_or(0);

        let preview = ModpackPreview {
            format: "curseforge".to_string(),
            name,
            version_id,
            summary: format!("CurseForge 整合包（含 {file_count} 项外部模组清单）"),
            mc_version,
            loader,
            loader_version,
            client_file_count: file_count,
        };
        return Ok((preview, Vec::new(), overrides_dir));
    }

    Err("未在压缩包中找到 modrinth.index.json 或 manifest.json，请确认是否为有效整合包".to_string())
}

pub fn inspect_modpack_path(file_path: &str) -> Result<ModpackPreview, String> {
    let path = Path::new(file_path);
    let fallback_name = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Imported Modpack".to_string());
    let file = std::fs::File::open(path).map_err(|e| format!("打开整合包文件失败: {e}"))?;
    let archive = zip::ZipArchive::new(file).map_err(|e| format!("解析整合包 ZIP 失败: {e}"))?;
    let (preview, _, _) = inspect_archive_reader(archive, &fallback_name)?;
    Ok(preview)
}

pub fn inspect_modpack_bytes(filename: &str, bytes: &[u8]) -> Result<ModpackPreview, String> {
    let fallback_name = Path::new(filename)
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Imported Modpack".to_string());
    let archive = zip::ZipArchive::new(Cursor::new(bytes))
        .map_err(|e| format!("解析整合包 ZIP 失败: {e}"))?;
    let (preview, _, _) = inspect_archive_reader(archive, &fallback_name)?;
    Ok(preview)
}

fn extract_overrides_from_reader<R: Read + std::io::Seek>(
    mut archive: zip::ZipArchive<R>,
    game_dir: &Path,
    overrides_prefix: &str,
) -> Result<usize, String> {
    let mut extracted = 0usize;
    let base_prefix = format!("{}/", overrides_prefix.trim_end_matches('/'));
    let client_prefix = "client-overrides/";

    // Extract `overrides/` first, then `client-overrides/` so client overrides take precedence
    for prefix in [base_prefix.as_str(), client_prefix] {
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| format!("读取压缩条目失败: {e}"))?;
            if entry.is_dir() {
                continue;
            }
            let name = entry.name().replace('\\', "/");
            let Some(rel) = name.strip_prefix(prefix) else {
                continue;
            };
            if !is_safe_rel_path(rel) {
                continue;
            }
            let dest = game_dir.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
            if let Some(parent) = dest.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("创建覆写目录失败: {e}"))?;
            }
            let mut buf = Vec::new();
            entry
                .read_to_end(&mut buf)
                .map_err(|e| format!("读取覆写文件失败 ({rel}): {e}"))?;
            std::fs::write(&dest, &buf)
                .map_err(|e| format!("写入覆写文件失败 ({rel}): {e}"))?;
            extracted += 1;
        }
    }
    Ok(extracted)
}

async fn import_modpack_internal(
    app: &AppHandle,
    instance_id: &str,
    preview: ModpackPreview,
    files: Vec<MrpackFileEntry>,
    overrides_extracted: usize,
    game_dir: PathBuf,
    mirror: &str,
    java_path: Option<&str>,
) -> Result<ModpackImportResult, String> {
    let extract_task_id = format!("modpack-extract-{instance_id}");
    let _ = app.emit(
        "download-progress",
        DownloadProgressEvent {
            task_id: extract_task_id,
            title: format!("解压整合包覆写文件 ({})", preview.name),
            subtitle: Some(format!("已释放 {overrides_extracted} 个配置与资源文件")),
            progress: 100,
            speed_mbps: 0.0,
            status: "completed".to_string(),
        },
    );

    // 1. Install Vanilla Minecraft + Mod Loader (Fabric/Quilt/NeoForge/Forge)
    let loader_res = install_mod_loader(
        app,
        &preview.mc_version,
        &preview.loader,
        if preview.loader == "Vanilla" {
            None
        } else {
            Some(&preview.loader_version)
        },
        mirror,
        java_path,
    )
    .await?;

    // 2. Concurrently download all `.mrpack` client files with SHA1 verification & multi-URL fallback
    let files_task_id = format!("modpack-files-{instance_id}");
    let total_files = files.len();

    if total_files == 0 {
        let _ = app.emit(
            "download-progress",
            DownloadProgressEvent {
                task_id: files_task_id,
                title: format!("下载整合包模组 ({})", preview.name),
                subtitle: Some(if preview.format == "curseforge" {
                    "已解压覆写配置（CurseForge 在线模组下载将在接入 API Key 后支持）".to_string()
                } else {
                    "无额外在线下载文件".to_string()
                }),
                progress: 100,
                speed_mbps: 0.0,
                status: "completed".to_string(),
            },
        );
    } else {
        let _ = app.emit(
            "download-progress",
            DownloadProgressEvent {
                task_id: files_task_id.clone(),
                title: format!("下载整合包模组与资源 ({})", preview.name),
                subtitle: Some(format!("正在并发下载 (0/{total_files})")),
                progress: 1,
                speed_mbps: 0.0,
                status: "downloading".to_string(),
            },
        );

        let done_counter = Arc::new(AtomicUsize::new(0));
        let bytes_counter = Arc::new(AtomicU64::new(0));
        let last_emit = Arc::new(StdMutex::new(Instant::now()));
        let start = Instant::now();
        let app_ref = app.clone();
        let mir_owned = mirror.to_string();
        let pack_name = preview.name.clone();
        let tid = files_task_id.clone();

        let results: Vec<Result<(), String>> = stream::iter(files)
            .map(|entry| {
                let g_dir = game_dir.clone();
                let mir = mir_owned.clone();
                let app_c = app_ref.clone();
                let done_c = done_counter.clone();
                let bytes_c = bytes_counter.clone();
                let emit_c = last_emit.clone();
                let tid_c = tid.clone();
                let pname = pack_name.clone();
                async move {
                    let dest = g_dir.join(entry.rel_path.replace('/', std::path::MAIN_SEPARATOR_STR));
                    let mut last_err = String::new();
                    let mut ok_bytes = None;
                    for url in &entry.downloads {
                        match download_verified_file_quiet(url, &dest, entry.sha1.as_deref(), &mir).await {
                            Ok(b) => {
                                ok_bytes = Some(b);
                                break;
                            }
                            Err(e) => last_err = e,
                        }
                    }
                    let dl_bytes = ok_bytes.ok_or_else(|| {
                        format!("下载 {} 失败: {last_err}", entry.rel_path)
                    })?;
                    bytes_c.fetch_add(dl_bytes, Ordering::Relaxed);
                    let done = done_c.fetch_add(1, Ordering::Relaxed) + 1;

                    let should_emit = if done == total_files {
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
                        let pct = if done >= total_files {
                            100
                        } else {
                            ((done as f64 / total_files as f64) * 99.0).clamp(1.0, 99.0) as u8
                        };
                        let _ = app_c.emit(
                            "download-progress",
                            DownloadProgressEvent {
                                task_id: tid_c,
                                title: format!("下载整合包模组与资源 ({pname})"),
                                subtitle: Some(if done >= total_files {
                                    format!("全部 {total_files} 个文件下载并校验完成")
                                } else {
                                    format!("正在下载整合包文件 ({done}/{total_files})")
                                }),
                                progress: pct,
                                speed_mbps: speed,
                                status: if done >= total_files {
                                    "completed".to_string()
                                } else {
                                    "downloading".to_string()
                                },
                            },
                        );
                    }
                    Ok(())
                }
            })
            .buffer_unordered(12)
            .collect()
            .await;

        let mut errs = Vec::new();
        for r in results {
            if let Err(e) = r {
                errs.push(e);
            }
        }
        if !errs.is_empty() {
            return Err(format!(
                "整合包有 {} 个文件下载失败（首个错误：{}）",
                errs.len(),
                errs[0]
            ));
        }
    }

    Ok(ModpackImportResult {
        instance_id: instance_id.to_string(),
        name: preview.name.clone(),
        mc_version: preview.mc_version,
        loader: preview.loader,
        loader_version: loader_res.loader_version,
        downloaded_files: total_files,
        overrides_extracted,
        message: format!(
            "整合包「{}」导入完成（{} 个下载文件 + {} 个覆写文件）",
            preview.name, total_files, overrides_extracted
        ),
    })
}

/// Import a `.mrpack` or CurseForge `.zip` from a native local file path (used by Tauri drag-drop).
pub async fn import_modpack_from_path(
    app: &AppHandle,
    instance_id: &str,
    file_path: &str,
    mirror: &str,
    java_path: Option<&str>,
) -> Result<ModpackImportResult, String> {
    let game_dir = resolve_instance_game_dir(instance_id, None);
    let path_owned = file_path.to_string();
    let g_dir_clone = game_dir.clone();

    let (preview, files, overrides_count) = tokio::task::spawn_blocking(move || {
        let path = Path::new(&path_owned);
        let fallback = path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "Modpack".to_string());
        let file = std::fs::File::open(path).map_err(|e| format!("打开整合包失败: {e}"))?;
        let archive = zip::ZipArchive::new(file).map_err(|e| format!("解析 ZIP 失败: {e}"))?;
        let (preview, files, overrides_prefix) = inspect_archive_reader(archive, &fallback)?;

        std::fs::create_dir_all(&g_dir_clone)
            .map_err(|e| format!("创建实例目录失败: {e}"))?;
        let file2 = std::fs::File::open(path).map_err(|e| format!("重新打开整合包失败: {e}"))?;
        let archive2 = zip::ZipArchive::new(file2).map_err(|e| format!("解析 ZIP 失败: {e}"))?;
        let count = extract_overrides_from_reader(archive2, &g_dir_clone, &overrides_prefix)?;
        Ok::<_, String>((preview, files, count))
    })
    .await
    .map_err(|e| format!("解包线程异常: {e}"))??;

    import_modpack_internal(
        app,
        instance_id,
        preview,
        files,
        overrides_count,
        game_dir,
        mirror,
        java_path,
    )
    .await
}

/// Import a `.mrpack` or CurseForge `.zip` from raw bytes (used by `<input type="file">`).
pub async fn import_modpack_from_bytes(
    app: &AppHandle,
    instance_id: &str,
    filename: &str,
    bytes: Vec<u8>,
    mirror: &str,
    java_path: Option<&str>,
) -> Result<ModpackImportResult, String> {
    let game_dir = resolve_instance_game_dir(instance_id, None);
    let fname_owned = filename.to_string();
    let g_dir_clone = game_dir.clone();

    let (preview, files, overrides_count) = tokio::task::spawn_blocking(move || {
        let fallback = Path::new(&fname_owned)
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "Modpack".to_string());
        let archive = zip::ZipArchive::new(Cursor::new(bytes.as_slice()))
            .map_err(|e| format!("解析整合包 ZIP 失败: {e}"))?;
        let (preview, files, overrides_prefix) = inspect_archive_reader(archive, &fallback)?;

        std::fs::create_dir_all(&g_dir_clone)
            .map_err(|e| format!("创建实例目录失败: {e}"))?;
        let archive2 = zip::ZipArchive::new(Cursor::new(bytes.as_slice()))
            .map_err(|e| format!("解析整合包 ZIP 失败: {e}"))?;
        let count = extract_overrides_from_reader(archive2, &g_dir_clone, &overrides_prefix)?;
        Ok::<_, String>((preview, files, count))
    })
    .await
    .map_err(|e| format!("解包线程异常: {e}"))??;

    import_modpack_internal(
        app,
        instance_id,
        preview,
        files,
        overrides_count,
        game_dir,
        mirror,
        java_path,
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn validates_safe_modpack_paths() {
        assert!(is_safe_rel_path("mods/sodium-0.6.jar"));
        assert!(is_safe_rel_path("config/iris.properties"));
        assert!(!is_safe_rel_path("../evil.jar"));
        assert!(!is_safe_rel_path("mods/../../evil.jar"));
        assert!(!is_safe_rel_path("/etc/passwd"));
        assert!(!is_safe_rel_path("C:\\Windows\\evil.dll"));
    }

    #[test]
    fn parses_mrpack_and_curseforge_loaders() {
        let deps = json!({ "minecraft": "1.21.1", "fabric-loader": "0.16.9" });
        let (mc, loader, lv) = parse_mrpack_dependencies(&deps).unwrap();
        assert_eq!(mc, "1.21.1");
        assert_eq!(loader, "Fabric");
        assert_eq!(lv, "0.16.9");

        let deps_nf = json!({ "minecraft": "1.21.1", "neoforge": "21.1.72" });
        assert_eq!(
            parse_mrpack_dependencies(&deps_nf).unwrap(),
            ("1.21.1".to_string(), "NeoForge".to_string(), "21.1.72".to_string())
        );

        assert_eq!(
            parse_curseforge_loader_id("forge-47.3.0"),
            ("Forge".to_string(), "47.3.0".to_string())
        );
        assert_eq!(
            parse_curseforge_loader_id("neoforge-21.1.50"),
            ("NeoForge".to_string(), "21.1.50".to_string())
        );
    }
}
