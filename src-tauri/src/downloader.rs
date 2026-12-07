use crate::mirrors::rewrite_url;
use crate::models::DownloadProgressEvent;
use futures_util::StreamExt;
use reqwest::Client;
use sha1::{Digest, Sha1};
use std::path::Path;
use std::time::Instant;
use tauri::{AppHandle, Emitter};
use tokio::fs;
use tokio::io::AsyncWriteExt;

/// Download a file with optional BMCLAPI mirror rewrite, SHA1 verification, and live progress events.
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
                return Ok(());
            }
        }
    }

    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("创建目录失败: {e}"))?;
    }

    let client = Client::builder()
        .user_agent("LuminaLauncher/0.2.0")
        .build()
        .map_err(|e| e.to_string())?;

    let target_url = rewrite_url(url, mirror);
    let resp = match client.get(&target_url).send().await {
        Ok(r) if r.status().is_success() => r,
        _ => client
            .get(url)
            .send()
            .await
            .map_err(|e| format!("下载请求失败: {e}"))?,
    };

    if !resp.status().is_success() {
        return Err(format!("HTTP 状态异常: {}", resp.status()));
    }

    let total = resp.content_length().unwrap_or(0);
    let mut file = fs::File::create(dest)
        .await
        .map_err(|e| format!("创建目标文件失败: {e}"))?;

    let mut downloaded: u64 = 0;
    let start = Instant::now();
    let mut stream = resp.bytes_stream();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("读取数据流失败: {e}"))?;
        file.write_all(&bytes)
            .await
            .map_err(|e| format!("写入文件失败: {e}"))?;
        downloaded += bytes.len() as u64;

        let progress = if total > 0 {
            ((downloaded as f64 / total as f64) * 100.0).min(100.0) as u8
        } else {
            50
        };
        let elapsed = start.elapsed().as_secs_f64().max(0.05);
        let speed_mbps = (downloaded as f64 / 1_048_576.0) / elapsed;

        let _ = app.emit(
            "download-progress",
            DownloadProgressEvent {
                task_id: task_id.to_string(),
                title: title.to_string(),
                progress,
                speed_mbps,
                status: "downloading".to_string(),
            },
        );
    }

    file.flush().await.map_err(|e| e.to_string())?;

    if let Some(expected) = expected_sha1 {
        let valid = verify_sha1(dest, expected).await?;
        if !valid {
            let _ = fs::remove_file(dest).await;
            return Err("SHA1 校验失败，已自动清理损坏文件".to_string());
        }
    }

    let _ = app.emit(
        "download-progress",
        DownloadProgressEvent {
            task_id: task_id.to_string(),
            title: title.to_string(),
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
