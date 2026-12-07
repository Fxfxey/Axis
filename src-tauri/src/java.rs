use crate::models::JavaRuntimeInfo;
use std::path::{Path, PathBuf};
use std::process::Command;

fn detect_major_version(java_exe: &Path) -> Option<(String, u32)> {
    let output = Command::new(java_exe).arg("-version").output().ok()?;
    let stderr = String::from_utf8_lossy(&output.stderr);
    let first_line = stderr.lines().next()?.trim().to_string();
    let quoted = first_line.split('"').nth(1)?;

    let major = if let Some(rest) = quoted.strip_prefix("1.") {
        rest.split('.').next()?.parse::<u32>().ok()?
    } else {
        quoted.split('.').next()?.parse::<u32>().ok()?
    };

    Some((quoted.to_string(), major))
}

fn collect_candidate_paths() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    let exe_name = if cfg!(windows) { "javaw.exe" } else { "java" };

    if let Ok(java_home) = std::env::var("JAVA_HOME") {
        candidates.push(PathBuf::from(java_home).join("bin").join(exe_name));
    }

    if let Some(home) = dirs::home_dir() {
        let lumina_runtimes = home.join(".lumina").join("runtimes");
        if let Ok(entries) = std::fs::read_dir(lumina_runtimes) {
            for entry in entries.flatten() {
                candidates.push(entry.path().join("bin").join(exe_name));
            }
        }
    }

    #[cfg(windows)]
    {
        for root in [
            r"C:\Program Files\Eclipse Adoptium",
            r"C:\Program Files\Zulu",
            r"C:\Program Files\Java",
            r"C:\Program Files\Microsoft",
        ] {
            if let Ok(entries) = std::fs::read_dir(root) {
                for entry in entries.flatten() {
                    candidates.push(entry.path().join("bin").join("javaw.exe"));
                }
            }
        }
    }

    candidates
        .into_iter()
        .filter(|p| p.exists())
        .collect()
}

pub fn scan_local_javas() -> Vec<JavaRuntimeInfo> {
    let mut found = Vec::new();
    let mut seen_majors = Vec::new();

    for path in collect_candidate_paths() {
        if let Some((ver_str, major)) = detect_major_version(&path) {
            if seen_majors.contains(&major) {
                continue;
            }
            seen_majors.push(major);
            let recommended = match major {
                21.. => "Minecraft 1.20.5+",
                17..=20 => "Minecraft 1.18 - 1.20.4",
                _ => "Minecraft 1.16.5 及更早版本",
            };
            found.push(JavaRuntimeInfo {
                id: format!("java-{major}"),
                version: format!("Java {ver_str}"),
                major,
                vendor: "Local Runtime".to_string(),
                path: path.to_string_lossy().to_string(),
                installed: true,
                recommended_for: recommended.to_string(),
            });
        }
    }

    // Ensure standard 21 / 17 / 8 slots are represented so UI can offer 1-click install
    for (major, label, rec) in [
        (21, "Java 21 (LTS)", "Minecraft 1.20.5+"),
        (17, "Java 17 (LTS)", "Minecraft 1.18 - 1.20.4"),
        (8, "Java 8", "Minecraft 1.16.5 及更早版本"),
    ] {
        if !seen_majors.contains(&major) {
            found.push(JavaRuntimeInfo {
                id: format!("java-{major}"),
                version: label.to_string(),
                major,
                vendor: "Eclipse Temurin".to_string(),
                path: "未安装（支持一键自动拉取）".to_string(),
                installed: false,
                recommended_for: rec.to_string(),
            });
        }
    }

    found.sort_by(|a, b| b.major.cmp(&a.major));
    found
}
