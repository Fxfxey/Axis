use crate::launcher::get_lumina_root;
use serde::Serialize;
use std::fs;

#[derive(Debug, Clone, Serialize)]
pub struct LocalScreenshotEntry {
    pub filename: String,
    pub instance_id: String,
    pub path: String,
    pub size_bytes: u64,
}

/// Scan `.lumina/instances/*/screenshots/*.png` for real local Minecraft screenshots.
pub fn scan_local_screenshots() -> Vec<LocalScreenshotEntry> {
    let instances_root = get_lumina_root().join("instances");
    let mut results = Vec::new();

    let Ok(inst_dirs) = fs::read_dir(&instances_root) else {
        return results;
    };

    for inst_entry in inst_dirs.flatten() {
        let inst_id = inst_entry.file_name().to_string_lossy().to_string();
        let shots_dir = inst_entry.path().join("screenshots");
        let Ok(files) = fs::read_dir(&shots_dir) else {
            continue;
        };

        for file in files.flatten() {
            let path = file.path();
            if path.extension().and_then(|e| e.to_str()) != Some("png") {
                continue;
            }
            let size_bytes = file.metadata().map(|m| m.len()).unwrap_or(0);
            results.push(LocalScreenshotEntry {
                filename: file.file_name().to_string_lossy().to_string(),
                instance_id: inst_id.clone(),
                path: path.to_string_lossy().to_string(),
                size_bytes,
            });
        }
    }

    results
}
