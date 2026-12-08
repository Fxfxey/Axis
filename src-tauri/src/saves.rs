use crate::launcher::resolve_instance_game_dir;
use chrono::Local;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;
use std::time::UNIX_EPOCH;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalSaveInfo {
    pub folder_name: String,
    pub size_bytes: u64,
    pub last_modified_ms: u64,
    pub has_level_dat: bool,
    pub icon_path: Option<String>,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveBackupResult {
    pub backup_filename: String,
    pub backup_path: String,
    pub size_bytes: u64,
}

fn dir_size_and_mtime(dir: &Path) -> (u64, u64) {
    let mut total_size: u64 = 0;
    let mut max_mtime: u64 = 0;

    let Ok(entries) = fs::read_dir(dir) else {
        return (0, 0);
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if let Ok(meta) = entry.metadata() {
            if let Ok(m) = meta.modified() {
                if let Ok(dur) = m.duration_since(UNIX_EPOCH) {
                    max_mtime = max_mtime.max(dur.as_millis() as u64);
                }
            }
            if meta.is_dir() {
                let (sub_size, sub_mtime) = dir_size_and_mtime(&p);
                total_size += sub_size;
                max_mtime = max_mtime.max(sub_mtime);
            } else {
                total_size += meta.len();
            }
        }
    }
    (total_size, max_mtime)
}

/// Scan `<game_dir>/saves/` for real Minecraft worlds (works for both isolated and external instances).
pub fn scan_instance_saves(
    instance_id: &str,
    external_dir_path: Option<&str>,
) -> Result<Vec<LocalSaveInfo>, String> {
    let saves_dir = resolve_instance_game_dir(instance_id, external_dir_path).join("saves");
    if !saves_dir.exists() {
        return Ok(Vec::new());
    }

    let entries = fs::read_dir(&saves_dir).map_err(|e| format!("读取 saves 目录失败: {e}"))?;
    let mut worlds = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let folder_name = entry.file_name().to_string_lossy().to_string();
        let has_level_dat = path.join("level.dat").exists();
        let icon = path.join("icon.png");
        let icon_path = if icon.exists() {
            Some(icon.to_string_lossy().to_string())
        } else {
            None
        };
        let (size_bytes, last_modified_ms) = dir_size_and_mtime(&path);

        worlds.push(LocalSaveInfo {
            folder_name,
            size_bytes,
            last_modified_ms,
            has_level_dat,
            icon_path,
            path: path.to_string_lossy().to_string(),
        });
    }

    worlds.sort_by(|a, b| b.last_modified_ms.cmp(&a.last_modified_ms));
    Ok(worlds)
}

fn add_dir_to_zip(
    zip: &mut ZipWriter<File>,
    root_dir: &Path,
    current_dir: &Path,
    options: SimpleFileOptions,
) -> Result<(), String> {
    let entries = fs::read_dir(current_dir).map_err(|e| format!("遍历存档目录失败: {e}"))?;
    let mut buf = [0u8; 64 * 1024];

    for entry in entries.flatten() {
        let path = entry.path();
        let rel = path
            .strip_prefix(root_dir)
            .map_err(|e| e.to_string())?
            .to_string_lossy()
            .replace('\\', "/");

        if path.is_dir() {
            zip.add_directory(format!("{rel}/"), options)
                .map_err(|e| format!("写入压缩目录项失败: {e}"))?;
            add_dir_to_zip(zip, root_dir, &path, options)?;
        } else {
            // Skip session.lock if locked by a running game
            if rel.ends_with("session.lock") {
                continue;
            }
            zip.start_file(&rel, options)
                .map_err(|e| format!("创建压缩文件项失败: {e}"))?;
            let mut f = File::open(&path).map_err(|e| format!("读取存档文件失败 ({rel}): {e}"))?;
            loop {
                let n = f.read(&mut buf).map_err(|e| format!("读取数据失败: {e}"))?;
                if n == 0 {
                    break;
                }
                zip.write_all(&buf[..n])
                    .map_err(|e| format!("写入 ZIP 失败: {e}"))?;
            }
        }
    }
    Ok(())
}

/// Compress `<game_dir>/saves/<folder_name>` into `<game_dir>/backups/<folder_name>-YYYYMMDD-HHMMSS.zip`.
pub fn backup_instance_save(
    instance_id: &str,
    external_dir_path: Option<&str>,
    folder_name: &str,
) -> Result<SaveBackupResult, String> {
    if folder_name.is_empty()
        || folder_name.contains('/')
        || folder_name.contains('\\')
        || folder_name.contains("..")
    {
        return Err("非法存档目录名".to_string());
    }

    let game_dir = resolve_instance_game_dir(instance_id, external_dir_path);
    let save_dir = game_dir.join("saves").join(folder_name);
    if !save_dir.exists() || !save_dir.is_dir() {
        return Err(format!("未找到存档目录: {folder_name}"));
    }

    let backups_dir = game_dir.join("backups");
    fs::create_dir_all(&backups_dir).map_err(|e| format!("创建 backups 目录失败: {e}"))?;

    let stamp = Local::now().format("%Y%m%d-%H%M%S").to_string();
    let safe_name: String = folder_name
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let backup_filename = format!("{safe_name}-{stamp}.zip");
    let backup_path = backups_dir.join(&backup_filename);

    let file = File::create(&backup_path).map_err(|e| format!("创建备份 ZIP 失败: {e}"))?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    add_dir_to_zip(&mut zip, &save_dir, &save_dir, options)?;
    zip.finish().map_err(|e| format!("完成 ZIP 归档失败: {e}"))?;

    let size_bytes = fs::metadata(&backup_path).map(|m| m.len()).unwrap_or(0);

    Ok(SaveBackupResult {
        backup_filename,
        backup_path: backup_path.to_string_lossy().to_string(),
        size_bytes,
    })
}
