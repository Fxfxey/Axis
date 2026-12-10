use crate::launcher::get_lumina_root;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone, Serialize)]
pub struct ImportedVersionInfo {
    pub name: String,
    pub mc_version: String,
    pub loader: String,
    pub mod_count: usize,
    pub path: String,
}

/// Open an external HTTP/HTTPS URL safely in the OS default web browser (no shell metacharacter injection).
pub fn open_external_url(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if trimmed.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("链接包含非法空白或控制字符".to_string());
    }
    let parsed = reqwest::Url::parse(trimmed).map_err(|e| format!("无效的链接地址: {e}"))?;
    if !matches!(parsed.scheme(), "https" | "http") {
        return Err("仅允许打开 HTTP/HTTPS 链接".to_string());
    }
    let safe_url = parsed.as_str();

    #[cfg(target_os = "windows")]
    {
        Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", safe_url])
            .spawn()
            .map_err(|e| format!("打开系统浏览器失败: {e}"))?;
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(safe_url)
            .spawn()
            .map_err(|e| format!("打开系统浏览器失败: {e}"))?;
    }

    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(safe_url)
            .spawn()
            .map_err(|e| format!("打开系统浏览器失败: {e}"))?;
    }

    Ok(())
}

/// Open a local folder in the OS native file manager (with proper Windows backslashes!).
pub fn open_local_folder(path_str: &str) -> Result<(), String> {
    let target = if path_str.starts_with(".lumina") {
        let rel = path_str
            .trim_start_matches(".lumina")
            .trim_start_matches(['/', '\\']);
        let mut p = get_lumina_root();
        for part in rel.split(['/', '\\']).filter(|s| !s.is_empty()) {
            p.push(part);
        }
        p
    } else {
        PathBuf::from(path_str.replace('/', "\\"))
    };

    if !target.exists() {
        fs::create_dir_all(&target).map_err(|e| format!("创建目录失败: {e}"))?;
    }

    #[cfg(target_os = "windows")]
    {
        let win_path = target.to_string_lossy().replace('/', "\\");
        Command::new("explorer")
            .arg(&win_path)
            .spawn()
            .map_err(|e| format!("打开资源管理器失败: {e}"))?;
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("打开 Finder 失败: {e}"))?;
    }

    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("打开文件管理器失败: {e}"))?;
    }

    Ok(())
}

/// Parse Mojang/Forge/Fabric AND HMCL/PCL `patches[]` version JSON to detect real MC version & loader.
fn infer_loader_from_json(json_path: &Path) -> (String, String) {
    let Ok(text) = fs::read_to_string(json_path) else {
        return ("Unknown".to_string(), "Vanilla".to_string());
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(&text) else {
        return ("Unknown".to_string(), "Vanilla".to_string());
    };

    // HMCL / PCL format stores the real MC version inside patches[id == "game"].version
    let patch_mc = val
        .get("patches")
        .and_then(|p| p.as_array())
        .and_then(|arr| {
            arr.iter()
                .find(|item| item.get("id").and_then(|v| v.as_str()) == Some("game"))
                .and_then(|item| item.get("version").and_then(|v| v.as_str()))
        });

    let mc_ver = patch_mc
        .or_else(|| val.get("inheritsFrom").and_then(|v| v.as_str()))
        .or_else(|| val.get("id").and_then(|v| v.as_str()))
        .unwrap_or("Unknown")
        .to_string();

    let lower = text.to_lowercase();
    let loader = if lower.contains("neoforge") {
        "NeoForge"
    } else if lower.contains("fabricmc") || lower.contains("fabric-loader") {
        "Fabric"
    } else if lower.contains("quiltmc") {
        "Quilt"
    } else if lower.contains("minecraftforge") || lower.contains("forge") {
        "Forge"
    } else if lower.contains("optifine") {
        "OptiFine"
    } else {
        "Vanilla"
    };

    (mc_ver, loader.to_string())
}

/// Scan an existing `.minecraft` directory (HMCL / PCL / Official) for installed versions.
pub fn scan_dot_minecraft(dot_mc_path: &str) -> Result<Vec<ImportedVersionInfo>, String> {
    let root = PathBuf::from(dot_mc_path.replace('/', "\\"));
    let versions_dir = root.join("versions");
    if !versions_dir.exists() {
        return Err(format!("未找到 versions 目录：{}", versions_dir.display()));
    }

    let entries = fs::read_dir(&versions_dir).map_err(|e| format!("读取目录失败: {e}"))?;
    let mut results = Vec::new();

    for entry in entries.flatten() {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let json_path = dir.join(format!("{name}.json"));
        let (mc_version, loader) = if json_path.exists() {
            infer_loader_from_json(&json_path)
        } else {
            (name.clone(), "Vanilla".to_string())
        };

        let mods_dir = dir.join("mods");
        let mod_count = fs::read_dir(&mods_dir)
            .map(|rd| {
                rd.flatten()
                    .filter(|f| f.path().extension().and_then(|e| e.to_str()) == Some("jar"))
                    .count()
            })
            .unwrap_or(0);

        results.push(ImportedVersionInfo {
            name,
            mc_version,
            loader,
            mod_count,
            path: dir.to_string_lossy().to_string(),
        });
    }

    Ok(results)
}

/// Delete a managed isolated instance folder inside `.lumina/instances/<id>`.
pub fn delete_isolated_instance_folder(instance_id: &str) -> Result<(), String> {
    if instance_id.is_empty() || instance_id.contains(['/', '\\', '.']) {
        return Err("非法实例 ID".to_string());
    }
    let dir = get_lumina_root().join("instances").join(instance_id);
    if dir.exists() {
        fs::remove_dir_all(&dir).map_err(|e| format!("删除实例目录失败: {e}"))?;
    }
    Ok(())
}
