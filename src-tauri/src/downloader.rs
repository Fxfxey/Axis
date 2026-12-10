use crate::mirrors::rewrite_url;
use crate::models::DownloadProgressEvent;
use futures_util::StreamExt;
use reqwest::Client;
use sha1::{Digest, Sha1};
use std::path::Path;
use std::sync::LazyLock;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::fs;
use tokio::io::AsyncWriteExt;

/// Shared pooled HTTP client (reuses TLS/HTTP2 connections across all concurrent downloads).
pub static DOWNLOAD_CLIENT: LazyLock<Client> = LazyLock::new(|| {
    Client::builder()
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(120))
        .pool_max_idle_per_host(16)
        .user_agent("AxisLauncher/0.4.0")
        .build()
        .unwrap_or_default()
});

const EMIT_INTERVAL: Duration = Duration::from_millis(120);

/// Quiet verified download for batch pipelines (returns downloaded bytes; 0 if already cached).
pub async fn download_verified_file_quiet(
    url: &str,
    dest: &Path,
    expected_sha1: Option<&str>,
    mirror: &str,
) -> Result<u64, String> {
    if dest.exists() {
        if let Some(expected) = expected_sha1 {
            if verify_sha1(dest, expected).await.unwrap_or(false) {
                return Ok(0);
            }
        } else if std::fs::metadata(dest).map(|m| m.len() > 0).unwrap_or(false) {
            return Ok(0);
        }
    }

    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("创建目录失败: {e}"))?;
    }

    let target_url = rewrite_url(url, mirror);
    let resp = match DOWNLOAD_CLIENT.get(&target_url).send().await {
        Ok(r) if r.status().is_success() => r,
        _ => DOWNLOAD_CLIENT
            .get(url)
            .send()
            .await
            .map_err(|e| format!("下载请求失败: {e}"))?,
    };

    if !resp.status().is_success() {
        return Err(format!("HTTP 状态异常: {}", resp.status()));
    }

    let tmp_dest = dest.with_extension("part");
    let mut file = fs::File::create(&tmp_dest)
        .await
        .map_err(|e| format!("创建临时文件失败: {e}"))?;

    let mut downloaded: u64 = 0;
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("读取数据流失败: {e}"))?;
        file.write_all(&bytes)
            .await
            .map_err(|e| format!("写入文件失败: {e}"))?;
        downloaded += bytes.len() as u64;
    }
    file.flush().await.map_err(|e| e.to_string())?;
    drop(file);

    if let Some(expected) = expected_sha1 {
        let valid = verify_sha1(&tmp_dest, expected).await?;
        if !valid {
            let _ = fs::remove_file(&tmp_dest).await;
            return Err("SHA1 校验失败，已自动清理损坏文件".to_string());
        }
    }

    fs::rename(&tmp_dest, dest)
        .await
        .map_err(|e| format!("写入目标文件失败: {e}"))?;

    Ok(downloaded)
}

/// Download a single file with optional BMCLAPI mirror rewrite, SHA1 verification, and 120ms-throttled progress events.
pub async fn download_verified_file(
    app: &AppHandle,
    task_id: &str,
    title: &str,
    url: &str,
    dest: &Path,
    expected_sha1: Option<&str>,
    mirror: &str,
) -> Result<(), String> {
    if dest.exists() {
        if let Some(expected) = expected_sha1 {
            if verify_sha1(dest, expected).await.unwrap_or(false) {
                let _ = app.emit(
                    "download-progress",
                    DownloadProgressEvent {
                        task_id: task_id.to_string(),
                        title: title.to_string(),
                        subtitle: Some("本地缓存校验通过".to_string()),
                        progress: 100,
                        speed_mbps: 0.0,
                        status: "completed".to_string(),
                    },
                );
                return Ok(());
            }
        }
    }

    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("创建目录失败: {e}"))?;
    }

    let _ = app.emit(
        "download-progress",
        DownloadProgressEvent {
            task_id: task_id.to_string(),
            title: title.to_string(),
            subtitle: Some("正在连接下载节点...".to_string()),
            progress: 1,
            speed_mbps: 0.0,
            status: "downloading".to_string(),
        },
    );

    let target_url = rewrite_url(url, mirror);
    let resp = match DOWNLOAD_CLIENT.get(&target_url).send().await {
        Ok(r) if r.status().is_success() => r,
        _ => DOWNLOAD_CLIENT
            .get(url)
            .send()
            .await
            .map_err(|e| format!("下载请求失败: {e}"))?,
    };

    if !resp.status().is_success() {
        return Err(format!("HTTP 状态异常: {}", resp.status()));
    }

    let total = resp.content_length().unwrap_or(0);
    let tmp_dest = dest.with_extension("part");
    let mut file = fs::File::create(&tmp_dest)
        .await
        .map_err(|e| format!("创建目标文件失败: {e}"))?;

    let mut downloaded: u64 = 0;
    let start = Instant::now();
    let mut last_emit = Instant::now() - EMIT_INTERVAL;
    let mut stream = resp.bytes_stream();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("读取数据流失败: {e}"))?;
        file.write_all(&bytes)
            .await
            .map_err(|e| format!("写入文件失败: {e}"))?;
        downloaded += bytes.len() as u64;

        let now = Instant::now();
        if now.duration_since(last_emit) >= EMIT_INTERVAL {
            last_emit = now;
            let progress = if total > 0 {
                ((downloaded as f64 / total as f64) * 99.0).clamp(1.0, 99.0) as u8
            } else {
                50
            };
            let elapsed = start.elapsed().as_secs_f64().max(0.05);
            let speed_mbps = (downloaded as f64 / 1_048_576.0) / elapsed;
            let sub = if total > 0 {
                format!(
                    "正在下载 {:.1} / {:.1} MB",
                    downloaded as f64 / 1_048_576.0,
                    total as f64 / 1_048_576.0
                )
            } else {
                format!("正在下载 {:.1} MB", downloaded as f64 / 1_048_576.0)
            };

            let _ = app.emit(
                "download-progress",
                DownloadProgressEvent {
                    task_id: task_id.to_string(),
                    title: title.to_string(),
                    subtitle: Some(sub),
                    progress,
                    speed_mbps,
                    status: "downloading".to_string(),
                },
            );
        }
    }

    file.flush().await.map_err(|e| e.to_string())?;
    drop(file);

    if let Some(expected) = expected_sha1 {
        let valid = verify_sha1(&tmp_dest, expected).await?;
        if !valid {
            let _ = fs::remove_file(&tmp_dest).await;
            return Err("SHA1 校验失败，已自动清理损坏文件".to_string());
        }
    }

    fs::rename(&tmp_dest, dest)
        .await
        .map_err(|e| format!("写入目标文件失败: {e}"))?;

    let _ = app.emit(
        "download-progress",
        DownloadProgressEvent {
            task_id: task_id.to_string(),
            title: title.to_string(),
            subtitle: Some("下载与校验完成".to_string()),
            progress: 100,
            speed_mbps: 0.0,
            status: "completed".to_string(),
        },
    );

    Ok(())
}

async fn verify_sha1(path: &Path, expected: &str) -> Result<bool, String> {
    let data = fs::read(path).await.map_err(|e| e.to_string())?;
    let mut hasher = Sha1::new();
    hasher.update(&data);
    let actual = hex::encode(hasher.finalize());
    Ok(actual.eq_ignore_ascii_case(expected))
}
