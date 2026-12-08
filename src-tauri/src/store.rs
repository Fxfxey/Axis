use crate::launcher::get_lumina_root;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Serialize)]
pub struct LocalScreenshotEntry {
    pub filename: String,
    pub instance_id: String,
    pub path: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ExtraScreenshotSource {
    pub instance_id: String,
    pub game_dir: String,
}

fn collect_screenshots_from_dir(
    shots_dir: &Path,
    inst_id: &str,
    seen_paths: &mut HashSet<String>,
    results: &mut Vec<LocalScreenshotEntry>,
) {
    let Ok(files) = fs::read_dir(shots_dir) else {
        return;
    };
    for file in files.flatten() {
        let path = file.path();
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_lowercase());
        if !matches!(ext.as_deref(), Some("png" | "jpg" | "jpeg" | "webp")) {
            continue;
        }
        let path_str = path.to_string_lossy().to_string();
        if !seen_paths.insert(path_str.clone()) {
            continue;
        }
        let meta = file.metadata().ok();
        let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let modified_ms = meta
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        results.push(LocalScreenshotEntry {
            filename: file.file_name().to_string_lossy().to_string(),
            instance_id: inst_id.to_string(),
            path: path_str,
            size_bytes,
            modified_ms,
        });
    }
}

/// Scan `.lumina/instances/*/screenshots/*.png` AND any external mounted instances' `screenshots/`.
pub fn scan_local_screenshots(
    extra_sources: Option<Vec<ExtraScreenshotSource>>,
) -> Vec<LocalScreenshotEntry> {
    let instances_root = get_lumina_root().join("instances");
    let mut results = Vec::new();
    let mut seen = HashSet::new();

    if let Ok(inst_dirs) = fs::read_dir(&instances_root) {
        for inst_entry in inst_dirs.flatten() {
            if !inst_entry.path().is_dir() {
                continue;
            }
            let inst_id = inst_entry.file_name().to_string_lossy().to_string();
            let shots_dir = inst_entry.path().join("screenshots");
            collect_screenshots_from_dir(&shots_dir, &inst_id, &mut seen, &mut results);
        }
    }

    if let Some(extras) = extra_sources {
        for src in extras {
            let trimmed = src.game_dir.trim();
            if trimmed.is_empty() {
                continue;
            }
            let shots_dir = Path::new(trimmed).join("screenshots");
            collect_screenshots_from_dir(&shots_dir, &src.instance_id, &mut seen, &mut results);
        }
    }

    results.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    results
}
