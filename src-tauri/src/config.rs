use crate::launcher::get_lumina_root;
use std::fs;
use std::path::PathBuf;

const ALLOWED_KEYS: &[&str] = &["settings", "instances", "accounts"];

pub fn get_config_dir() -> PathBuf {
    get_lumina_root().join("config")
}

fn resolve_config_path(name: &str) -> Result<PathBuf, String> {
    if !ALLOWED_KEYS.contains(&name) {
        return Err(format!("不支持的配置文件名: {name}"));
    }
    Ok(get_config_dir().join(format!("{name}.json")))
}

/// Read `.lumina/config/<name>.json` if it exists; returns `Ok(None)` if not yet migrated.
pub fn load_config_file(name: &str) -> Result<Option<String>, String> {
    let path = resolve_config_path(name)?;
    if !path.exists() {
        return Ok(None);
    }
    let text = fs::read_to_string(&path).map_err(|e| format!("读取配置失败 ({name}): {e}"))?;
    Ok(Some(text))
}

/// Atomically persist JSON string to `.lumina/config/<name>.json`.
pub fn save_config_file(name: &str, content: &str) -> Result<(), String> {
    let dir = get_config_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("创建配置目录失败: {e}"))?;
    let path = resolve_config_path(name)?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, content).map_err(|e| format!("写入临时配置失败 ({name}): {e}"))?;
    fs::rename(&tmp, &path).map_err(|e| format!("替换配置文件失败 ({name}): {e}"))?;
    Ok(())
}
