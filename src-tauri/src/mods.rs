use crate::downloader::download_verified_file;
use crate::launcher::resolve_instance_game_dir;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha1::{Digest, Sha1};
use std::collections::HashMap;
use std::io::Read;
use std::path::Path;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, UNIX_EPOCH};
use tauri::AppHandle;

/// In-memory cache keyed by full file path -> (size_bytes, modified_ms, parsed LocalModInfo).
/// Avoids re-opening and re-hashing hundreds of unchanged JARs on large modpacks (e.g. 380+ mods).
static MOD_SCAN_CACHE: LazyLock<Mutex<HashMap<String, (u64, u64, LocalModInfo)>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalModInfo {
    pub filename: String,
    pub mod_id: String,
    pub name: String,
    pub version: String,
    pub authors: String,
    pub description: String,
    pub dependencies: Vec<String>,
    pub loader_hint: String,
    pub enabled: bool,
    pub size_bytes: u64,
    pub sha1: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModUpdateInfo {
    pub current_sha1: String,
    pub project_id: String,
    pub version_id: String,
    pub version_number: String,
    pub filename: String,
    pub download_url: String,
    pub new_sha1: String,
    pub size_bytes: u64,
}

pub fn validate_safe_filename(filename: &str) -> Result<(), String> {
    if filename.is_empty()
        || filename.contains('/')
        || filename.contains('\\')
        || filename.contains("..")
    {
        return Err("非法文件名".to_string());
    }
    Ok(())
}

fn read_manifest_version(archive: &mut zip::ZipArchive<std::fs::File>) -> Option<String> {
    let mut mf = archive.by_name("META-INF/MANIFEST.MF").ok()?;
    let mut text = String::new();
    mf.read_to_string(&mut text).ok()?;
    for line in text.lines() {
        if let Some(v) = line.strip_prefix("Implementation-Version:") {
            let trimmed = v.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    None
}

fn parse_fabric_mod_json(text: &str) -> Option<(String, String, String, String, String, Vec<String>)> {
    let val: Value = serde_json::from_str(text).ok()?;
    let mod_id = val.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let name = val
        .get("name")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or(&mod_id)
        .to_string();
    let version = val.get("version").and_then(|v| v.as_str()).unwrap_or("Unknown").to_string();
    let description = val.get("description").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let authors = val
        .get("authors")
        .and_then(|a| a.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    item.as_str()
                        .map(|s| s.to_string())
                        .or_else(|| item.get("name").and_then(|n| n.as_str()).map(|s| s.to_string()))
                })
                .collect::<Vec<_>>()
                .join(", ")
        })
        .unwrap_or_default();
    let deps = val
        .get("depends")
        .and_then(|d| d.as_object())
        .map(|obj| {
            obj.keys()
                .filter(|k| !matches!(k.as_str(), "minecraft" | "java" | "fabricloader"))
                .cloned()
                .take(4)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    Some((mod_id, name, version, authors, description, deps))
}

fn parse_quilt_mod_json(text: &str) -> Option<(String, String, String, String, String, Vec<String>)> {
    let val: Value = serde_json::from_str(text).ok()?;
    let ql = val.get("quilt_loader")?;
    let mod_id = ql.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let version = ql.get("version").and_then(|v| v.as_str()).unwrap_or("Unknown").to_string();
    let meta = ql.get("metadata");
    let name = meta
        .and_then(|m| m.get("name"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or(&mod_id)
        .to_string();
    let description = meta
        .and_then(|m| m.get("description"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let authors = meta
        .and_then(|m| m.get("contributors"))
        .and_then(|c| c.as_object())
        .map(|obj| obj.keys().cloned().collect::<Vec<_>>().join(", "))
        .unwrap_or_default();
    Some((mod_id, name, version, authors, description, Vec::new()))
}

fn parse_mods_toml(
    text: &str,
    manifest_ver: Option<&str>,
) -> Option<(String, String, String, String, String, Vec<String>)> {
    let val: toml::Value = toml::from_str(text).ok()?;
    let mods_arr = val.get("mods")?.as_array()?;
    let first = mods_arr.first()?;

    let mod_id = first
        .get("modId")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let name = first
        .get("displayName")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or(&mod_id)
        .to_string();
    let raw_ver = first
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("Unknown");
    let version = if raw_ver.contains("${file.jarVersion}") {
        manifest_ver.unwrap_or("Unknown").to_string()
    } else {
        raw_ver.to_string()
    };
    let authors = first
        .get("authors")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let description = first
        .get("description")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .lines()
        .next()
        .unwrap_or("")
        .to_string();

    let mut deps = Vec::new();
    if let Some(dep_table) = val.get("dependencies").and_then(|d| d.as_table()) {
        if let Some(dep_list) = dep_table.get(&mod_id).and_then(|v| v.as_array()) {
            for dep in dep_list {
                let mandatory = dep
                    .get("mandatory")
                    .and_then(|m| m.as_bool())
                    .or_else(|| {
                        dep.get("type")
                            .and_then(|t| t.as_str())
                            .map(|t| t.eq_ignore_ascii_case("required"))
                    })
                    .unwrap_or(false);
                if mandatory {
                    if let Some(did) = dep.get("modId").and_then(|v| v.as_str()) {
                        if !matches!(did, "minecraft" | "forge" | "neoforge") {
                            deps.push(did.to_string());
                        }
                    }
                }
            }
        }
    }
    deps.truncate(4);
    Some((mod_id, name, version, authors, description, deps))
}

fn read_zip_text(archive: &mut zip::ZipArchive<std::fs::File>, name: &str) -> Option<String> {
    let mut entry = archive.by_name(name).ok()?;
    let mut text = String::new();
    entry.read_to_string(&mut text).ok()?;
    Some(text)
}

fn inspect_mod_jar(path: &Path) -> Result<LocalModInfo, String> {
    let filename = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .ok_or("无效文件路径")?;
    let enabled = !filename.ends_with(".disabled");
    let bytes = std::fs::read(path).map_err(|e| format!("读取模组文件失败: {e}"))?;
    let size_bytes = bytes.len() as u64;

    let mut hasher = Sha1::new();
    hasher.update(&bytes);
    let sha1 = hex::encode(hasher.finalize());

    let stem_fallback = filename
        .trim_end_matches(".disabled")
        .trim_end_matches(".jar")
        .to_string();

    let mut mod_id = stem_fallback.clone();
    let mut name = stem_fallback.clone();
    let mut version = "Unknown".to_string();
    let mut authors = "Unknown".to_string();
    let mut description = String::new();
    let mut dependencies = Vec::new();
    let mut loader_hint = "Mod".to_string();

    if let Ok(file) = std::fs::File::open(path) {
        if let Ok(mut archive) = zip::ZipArchive::new(file) {
            let manifest_ver = read_manifest_version(&mut archive);

            if let Some(text) = read_zip_text(&mut archive, "fabric.mod.json") {
                if let Some((id, n, v, a, d, deps)) = parse_fabric_mod_json(&text) {
                    if !id.is_empty() { mod_id = id; }
                    if !n.is_empty() { name = n; }
                    version = v;
                    if !a.is_empty() { authors = a; }
                    description = d;
                    dependencies = deps;
                    loader_hint = "Fabric".to_string();
                }
            } else if let Some(text) = read_zip_text(&mut archive, "quilt.mod.json") {
                if let Some((id, n, v, a, d, deps)) = parse_quilt_mod_json(&text) {
                    if !id.is_empty() { mod_id = id; }
                    if !n.is_empty() { name = n; }
                    version = v;
                    if !a.is_empty() { authors = a; }
                    description = d;
                    dependencies = deps;
                    loader_hint = "Quilt".to_string();
                }
            } else if let Some(text) = read_zip_text(&mut archive, "META-INF/neoforge.mods.toml") {
                if let Some((id, n, v, a, d, deps)) =
                    parse_mods_toml(&text, manifest_ver.as_deref())
                {
                    if !id.is_empty() { mod_id = id; }
                    if !n.is_empty() { name = n; }
                    version = v;
                    if !a.is_empty() { authors = a; }
                    description = d;
                    dependencies = deps;
                    loader_hint = "NeoForge".to_string();
                }
            } else if let Some(text) = read_zip_text(&mut archive, "META-INF/mods.toml") {
                if let Some((id, n, v, a, d, deps)) =
                    parse_mods_toml(&text, manifest_ver.as_deref())
                {
                    if !id.is_empty() { mod_id = id; }
                    if !n.is_empty() { name = n; }
                    version = v;
                    if !a.is_empty() { authors = a; }
                    description = d;
                    dependencies = deps;
                    loader_hint = "Forge".to_string();
                }
            }
        }
    }

    Ok(LocalModInfo {
        filename,
        mod_id,
        name,
        version,
        authors,
        description,
        dependencies,
        loader_hint,
        enabled,
        size_bytes,
        sha1,
        path: path.to_string_lossy().to_string(),
    })
}

fn file_fingerprint(path: &Path) -> Option<(u64, u64)> {
    let meta = std::fs::metadata(path).ok()?;
    let size = meta.len();
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Some((size, mtime))
}

fn inspect_mod_jar_cached(path: &Path) -> Result<LocalModInfo, String> {
    let key = path.to_string_lossy().to_string();
    if let Some((size, mtime)) = file_fingerprint(path) {
        if let Ok(cache) = MOD_SCAN_CACHE.lock() {
            if let Some((c_size, c_mtime, cached)) = cache.get(&key) {
                if *c_size == size && *c_mtime == mtime {
                    return Ok(cached.clone());
                }
            }
        }
        let parsed = inspect_mod_jar(path)?;
        if let Ok(mut cache) = MOD_SCAN_CACHE.lock() {
            cache.insert(key, (size, mtime, parsed.clone()));
        }
        return Ok(parsed);
    }
    inspect_mod_jar(path)
}

/// Scan `<game_dir>/mods` for `*.jar` and `*.jar.disabled`, parsing internal metadata and computing SHA1.
pub fn scan_instance_mods(
    instance_id: &str,
    external_dir_path: Option<&str>,
) -> Result<Vec<LocalModInfo>, String> {
    let mods_dir = resolve_instance_game_dir(instance_id, external_dir_path).join("mods");
    if !mods_dir.exists() {
        return Ok(Vec::new());
    }

    let entries = std::fs::read_dir(&mods_dir).map_err(|e| format!("读取 mods 目录失败: {e}"))?;
    let mut mods = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let fname = entry.file_name().to_string_lossy().to_string();
        if !(fname.ends_with(".jar") || fname.ends_with(".jar.disabled")) {
            continue;
        }
        if let Ok(info) = inspect_mod_jar_cached(&path) {
            mods.push(info);
        }
    }

    mods.sort_by(|a, b| {
        b.enabled
            .cmp(&a.enabled)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(mods)
}

/// Physically rename `<name>.jar` <-> `<name>.jar.disabled` on disk.
pub fn toggle_instance_mod(
    instance_id: &str,
    external_dir_path: Option<&str>,
    filename: &str,
) -> Result<LocalModInfo, String> {
    validate_safe_filename(filename)?;
    let mods_dir = resolve_instance_game_dir(instance_id, external_dir_path).join("mods");
    let src = mods_dir.join(filename);
    if !src.exists() {
        return Err(format!("未找到模组文件: {filename}"));
    }

    let next_name = if let Some(stripped) = filename.strip_suffix(".disabled") {
        stripped.to_string()
    } else {
        format!("{filename}.disabled")
    };
    let dst = mods_dir.join(&next_name);
    std::fs::rename(&src, &dst).map_err(|e| format!("重命名模组文件失败: {e}"))?;
    inspect_mod_jar(&dst)
}

/// Physically delete a mod file from `<game_dir>/mods/`.
pub fn delete_instance_mod(
    instance_id: &str,
    external_dir_path: Option<&str>,
    filename: &str,
) -> Result<(), String> {
    validate_safe_filename(filename)?;
    let target = resolve_instance_game_dir(instance_id, external_dir_path)
        .join("mods")
        .join(filename);
    if target.exists() {
        std::fs::remove_file(&target).map_err(|e| format!("删除模组失败: {e}"))?;
    }
    Ok(())
}

/// Save dropped/uploaded `.jar` bytes directly into `<game_dir>/mods/`.
pub fn install_local_mod_bytes(
    instance_id: &str,
    external_dir_path: Option<&str>,
    filename: &str,
    bytes: &[u8],
) -> Result<LocalModInfo, String> {
    validate_safe_filename(filename)?;
    if !filename.ends_with(".jar") {
        return Err("仅支持安装 .jar 格式模组文件".to_string());
    }
    let mods_dir = resolve_instance_game_dir(instance_id, external_dir_path).join("mods");
    std::fs::create_dir_all(&mods_dir).map_err(|e| format!("创建 mods 目录失败: {e}"))?;
    let dest = mods_dir.join(filename);
    std::fs::write(&dest, bytes).map_err(|e| format!("写入模组文件失败: {e}"))?;
    inspect_mod_jar(&dest)
}

/// Batch check mod updates by SHA1 hashes via Modrinth `POST /v2/version_files/update`.
pub async fn check_mod_updates(
    hashes: Vec<String>,
    loader: &str,
    mc_version: &str,
) -> Result<Vec<ModUpdateInfo>, String> {
    if hashes.is_empty() {
        return Ok(Vec::new());
    }

    let loader_norm = match loader.to_lowercase().as_str() {
        "fabric" => "fabric",
        "quilt" => "quilt",
        "neoforge" => "neoforge",
        "forge" => "forge",
        _ => "fabric",
    };

    let body = json!({
        "hashes": hashes,
        "algorithm": "sha1",
        "loaders": [loader_norm],
        "game_versions": [mc_version],
    });

    let resp = crate::downloader::DOWNLOAD_CLIENT
        .post("https://api.modrinth.com/v2/version_files/update")
        .timeout(Duration::from_secs(15))
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Modrinth 更新检测请求失败: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Modrinth 接口返回 HTTP {}", resp.status()));
    }

    let map: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析 Modrinth 更新响应失败: {e}"))?;

    let mut updates = Vec::new();
    if let Some(obj) = map.as_object() {
        for (current_sha1, ver_val) in obj {
            let Some(files) = ver_val.get("files").and_then(|f| f.as_array()) else {
                continue;
            };
            let primary = files
                .iter()
                .find(|f| f.get("primary").and_then(|p| p.as_bool()) == Some(true))
                .or_else(|| files.first());
            let Some(file) = primary else {
                continue;
            };
            let new_sha1 = file
                .pointer("/hashes/sha1")
                .and_then(|s| s.as_str())
                .unwrap_or("")
                .to_string();
            // Skip if already on the latest matching file
            if new_sha1.is_empty() || new_sha1.eq_ignore_ascii_case(current_sha1) {
                continue;
            }
            let download_url = file
                .get("url")
                .and_then(|u| u.as_str())
                .unwrap_or("")
                .to_string();
            let filename = file
                .get("filename")
                .and_then(|n| n.as_str())
                .unwrap_or("")
                .to_string();
            if download_url.is_empty() || filename.is_empty() {
                continue;
            }
            updates.push(ModUpdateInfo {
                current_sha1: current_sha1.clone(),
                project_id: ver_val
                    .get("project_id")
                    .and_then(|s| s.as_str())
                    .unwrap_or("")
                    .to_string(),
                version_id: ver_val
                    .get("id")
                    .and_then(|s| s.as_str())
                    .unwrap_or("")
                    .to_string(),
                version_number: ver_val
                    .get("version_number")
                    .and_then(|s| s.as_str())
                    .unwrap_or("Latest")
                    .to_string(),
                filename,
                download_url,
                new_sha1,
                size_bytes: file.get("size").and_then(|s| s.as_u64()).unwrap_or(0),
            });
        }
    }

    Ok(updates)
}

/// Download updated mod JAR, verify SHA1, preserve enabled/disabled state, and remove old JAR.
pub async fn update_instance_mod(
    app: &AppHandle,
    instance_id: &str,
    external_dir_path: Option<&str>,
    old_filename: &str,
    new_filename: &str,
    download_url: &str,
    new_sha1: &str,
    mirror: &str,
) -> Result<LocalModInfo, String> {
    validate_safe_filename(old_filename)?;
    validate_safe_filename(new_filename)?;

    let mods_dir = resolve_instance_game_dir(instance_id, external_dir_path).join("mods");
    let was_disabled = old_filename.ends_with(".disabled");
    let target_name = if was_disabled {
        format!("{new_filename}.disabled")
    } else {
        new_filename.to_string()
    };
    let dest = mods_dir.join(&target_name);

    download_verified_file(
        app,
        &format!("mod-upd-{new_filename}"),
        &format!("更新模组 {new_filename}"),
        download_url,
        &dest,
        if new_sha1.is_empty() { None } else { Some(new_sha1) },
        mirror,
    )
    .await?;

    if old_filename != target_name {
        let old_path = mods_dir.join(old_filename);
        if old_path.exists() {
            let _ = tokio::fs::remove_file(&old_path).await;
        }
    }

    inspect_mod_jar(&dest)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_unsafe_mod_filenames() {
        assert!(validate_safe_filename("sodium-0.6.jar").is_ok());
        assert!(validate_safe_filename("../evil.jar").is_err());
        assert!(validate_safe_filename("sub/mod.jar").is_err());
        assert!(validate_safe_filename("sub\\mod.jar").is_err());
        assert!(validate_safe_filename("").is_err());
    }

    #[test]
    fn parses_fabric_and_toml_mod_metadata() {
        let fabric = r#"{"id":"sodium","name":"Sodium","version":"0.6.0","authors":["jellysquid3"],"description":"Fast renderer","depends":{"fabric-api":"*","minecraft":"1.21.1"}}"#;
        let (id, name, ver, authors, _, deps) = parse_fabric_mod_json(fabric).unwrap();
        assert_eq!(id, "sodium");
        assert_eq!(name, "Sodium");
        assert_eq!(ver, "0.6.0");
        assert_eq!(authors, "jellysquid3");
        assert_eq!(deps, vec!["fabric-api".to_string()]);

        let toml_src = r#"
[[mods]]
modId = "jei"
version = "${file.jarVersion}"
displayName = "Just Enough Items"
authors = "mezz"
description = "View items and recipes"
"#;
        let (tid, tname, tver, tauth, _, _) =
            parse_mods_toml(toml_src, Some("19.21.0")).unwrap();
        assert_eq!(tid, "jei");
        assert_eq!(tname, "Just Enough Items");
        assert_eq!(tver, "19.21.0");
        assert_eq!(tauth, "mezz");
    }
}
