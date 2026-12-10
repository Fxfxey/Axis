use crate::downloader::download_verified_file;
use crate::launcher::get_lumina_root;
use crate::models::{DownloadProgressEvent, JavaRuntimeInfo};
use reqwest::Client;
use serde_json::Value;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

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

fn find_java_exe_in_dir(dir: &Path, exe_name: &str) -> Option<PathBuf> {
    let direct = dir.join("bin").join(exe_name);
    if direct.exists() {
        return Some(direct);
    }
    // Check one level nested (e.g. extracted jdk-21.0.x+y/bin/javaw.exe)
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            if entry.path().is_dir() {
                let nested = entry.path().join("bin").join(exe_name);
                if nested.exists() {
                    return Some(nested);
                }
            }
        }
    }
    None
}

fn collect_candidate_paths() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    let exe_name = if cfg!(windows) { "javaw.exe" } else { "java" };

    // 1. Prioritize Axis managed `.lumina/runtimes`
    let lumina_runtimes = get_lumina_root().join("runtimes");
    if let Ok(entries) = std::fs::read_dir(lumina_runtimes) {
        for entry in entries.flatten() {
            if entry.path().is_dir() {
                if let Some(exe) = find_java_exe_in_dir(&entry.path(), exe_name) {
                    candidates.push(exe);
                }
            }
        }
    }

    if let Ok(java_home) = std::env::var("JAVA_HOME") {
        candidates.push(PathBuf::from(java_home).join("bin").join(exe_name));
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
            let is_managed = path.to_string_lossy().contains(".lumina");
            found.push(JavaRuntimeInfo {
                id: format!("java-{major}"),
                version: format!("Java {ver_str}"),
                major,
                vendor: if is_managed {
                    "Eclipse Temurin (Axis)".to_string()
                } else {
                    "Local Runtime".to_string()
                },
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

fn adoptium_os() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "mac"
    } else {
        "linux"
    }
}

fn adoptium_arch() -> &'static str {
    if cfg!(target_arch = "aarch64") {
        "aarch64"
    } else {
        "x64"
    }
}

/// Resolve Adoptium Temurin download URL for Java 8 / 17 / 21 (supports Tsinghua / Adoptium API).
async fn resolve_temurin_download_url(major: u32, mirror: &str) -> Result<(String, String), String> {
    let os = adoptium_os();
    let arch = adoptium_arch();
    let client = Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("AxisLauncher/0.4.0")
        .build()
        .map_err(|e| e.to_string())?;

    let api_url = format!(
        "https://api.adoptium.net/v3/assets/latest/{major}/hotspot?architecture={arch}&image_type=jre&os={os}&vendor=eclipse"
    );

    if let Ok(resp) = client.get(&api_url).send().await {
        if resp.status().is_success() {
            if let Ok(val) = resp.json::<Value>().await {
                if let Some(pkg) = val
                    .as_array()
                    .and_then(|arr| arr.first())
                    .and_then(|item| item.pointer("/binary/package"))
                {
                    if let (Some(link), Some(name)) = (
                        pkg.get("link").and_then(|l| l.as_str()),
                        pkg.get("name").and_then(|n| n.as_str()),
                    ) {
                        // Rewrite GitHub release link through Tuna mirror if BMCLAPI is selected
                        let final_link = if mirror == "BMCLAPI" {
                            link.replace(
                                "https://github.com/adoptium/",
                                "https://mirrors.tuna.tsinghua.edu.cn/Adoptium/",
                            )
                        } else {
                            link.to_string()
                        };
                        return Ok((final_link, name.to_string()));
                    }
                }
            }
        }
    }

    // Fallback direct Adoptium binary redirect endpoint
    let direct_url = format!(
        "https://api.adoptium.net/v3/binary/latest/{major}/ga/{os}/{arch}/jre/hotspot/normal/eclipse"
    );
    let ext = if cfg!(windows) { "zip" } else { "tar.gz" };
    Ok((direct_url, format!("temurin-{major}-jre-{os}-{arch}.{ext}")))
}

fn extract_zip_strip_root(zip_path: &Path, dest_dir: &Path) -> Result<(), String> {
    if dest_dir.exists() {
        let _ = std::fs::remove_dir_all(dest_dir);
    }
    std::fs::create_dir_all(dest_dir).map_err(|e| format!("创建运行时目录失败: {e}"))?;

    let file = std::fs::File::open(zip_path).map_err(|e| format!("打开 Java 压缩包失败: {e}"))?;
    let mut archive =
        zip::ZipArchive::new(file).map_err(|e| format!("解析 Java ZIP 失败: {e}"))?;

    // Determine common single top-level folder prefix to strip
    let mut top_prefix: Option<String> = None;
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            if let Some(first) = entry.name().split('/').next() {
                if !first.is_empty() {
                    top_prefix = Some(format!("{first}/"));
                    break;
                }
            }
        }
    }

    let mut buf = [0u8; 64 * 1024];
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let raw_name = entry.name().to_string();
        let rel_name = match &top_prefix {
            Some(p) => raw_name.strip_prefix(p.as_str()).unwrap_or(&raw_name),
            None => &raw_name,
        };
        if rel_name.is_empty() || rel_name.contains("..") {
            continue;
        }
        let out_path = dest_dir.join(rel_name.replace('/', std::path::MAIN_SEPARATOR_STR));
        if entry.is_dir() {
            let _ = std::fs::create_dir_all(&out_path);
        } else {
            if let Some(parent) = out_path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let mut out_file = std::fs::File::create(&out_path)
                .map_err(|e| format!("解压文件失败 ({rel_name}): {e}"))?;
            loop {
                let n = entry.read(&mut buf).map_err(|e| e.to_string())?;
                if n == 0 {
                    break;
                }
                out_file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(())
}

/// Download and extract Eclipse Temurin Java 8 / 17 / 21 into `.lumina/runtimes/temurin-<major>/`.
pub async fn install_java_runtime(
    app: &AppHandle,
    major: u32,
    mirror: &str,
) -> Result<JavaRuntimeInfo, String> {
    if !matches!(major, 8 | 17 | 21) {
        return Err(format!("仅支持一键安装 Java 8 / 17 / 21（收到: {major}）"));
    }

    let task_id = format!("java-install-{major}");
    let root = get_lumina_root();
    let cache_dir = root.join("cache").join("runtimes");
    tokio::fs::create_dir_all(&cache_dir)
        .await
        .map_err(|e| format!("创建缓存目录失败: {e}"))?;

    let (download_url, filename) = resolve_temurin_download_url(major, mirror).await?;
    let archive_path = cache_dir.join(&filename);

    // Download with fallback to official Adoptium redirect if mirror fails
    let official_fallback = format!(
        "https://api.adoptium.net/v3/binary/latest/{major}/ga/{}/{}/jre/hotspot/normal/eclipse",
        adoptium_os(),
        adoptium_arch()
    );
    let dl_res = download_verified_file(
        app,
        &task_id,
        &format!("下载 Eclipse Temurin Java {major}"),
        &download_url,
        &archive_path,
        None,
        "Official",
    )
    .await;

    if dl_res.is_err() && download_url != official_fallback {
        download_verified_file(
            app,
            &task_id,
            &format!("回退官方源下载 Java {major}"),
            &official_fallback,
            &archive_path,
            None,
            "Official",
        )
        .await?;
    } else {
        dl_res?;
    }

    let _ = app.emit(
        "download-progress",
        DownloadProgressEvent {
            task_id: task_id.clone(),
            title: format!("安装 Eclipse Temurin Java {major}"),
            subtitle: Some("正在解压至 .lumina/runtimes/...".to_string()),
            progress: 92,
            speed_mbps: 0.0,
            status: "downloading".to_string(),
        },
    );

    let dest_dir = root.join("runtimes").join(format!("temurin-{major}"));
    let archive_clone = archive_path.clone();
    let dest_clone = dest_dir.clone();

    tokio::task::spawn_blocking(move || extract_zip_strip_root(&archive_clone, &dest_clone))
        .await
        .map_err(|e| format!("解压线程异常: {e}"))??;

    let _ = tokio::fs::remove_file(&archive_path).await;

    let exe_name = if cfg!(windows) { "javaw.exe" } else { "java" };
    let exe_path = find_java_exe_in_dir(&dest_dir, exe_name)
        .ok_or_else(|| format!("解压完成但未找到 {exe_name}"))?;
    let (ver_str, detected_major) =
        detect_major_version(&exe_path).unwrap_or((format!("{major}.0"), major));

    let _ = app.emit(
        "download-progress",
        DownloadProgressEvent {
            task_id,
            title: format!("Java {ver_str} 安装完成"),
            subtitle: Some("已就绪，可直接用于启动游戏".to_string()),
            progress: 100,
            speed_mbps: 0.0,
            status: "completed".to_string(),
        },
    );

    let recommended = match detected_major {
        21.. => "Minecraft 1.20.5+",
        17..=20 => "Minecraft 1.18 - 1.20.4",
        _ => "Minecraft 1.16.5 及更早版本",
    };

    Ok(JavaRuntimeInfo {
        id: format!("java-{detected_major}"),
        version: format!("Java {ver_str}"),
        major: detected_major,
        vendor: "Eclipse Temurin (Axis)".to_string(),
        path: exe_path.to_string_lossy().to_string(),
        installed: true,
        recommended_for: recommended.to_string(),
    })
}
