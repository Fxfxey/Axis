use crate::downloader::{download_verified_file, download_verified_file_quiet, DOWNLOAD_CLIENT};
use crate::launcher::get_lumina_root;
use crate::mirrors::{fetch_version_manifest, rewrite_url};
use crate::models::DownloadProgressEvent;
use futures_util::stream::{self, StreamExt};
use reqwest::Client;
use serde_json::Value;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, LazyLock, Mutex as StdMutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::fs;
use tokio::sync::Mutex;

static INSTALL_LOCK: LazyLock<Mutex<()>> = LazyLock::new(|| Mutex::new(()));

fn current_mojang_os() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

fn library_allowed_on_current_os(lib: &Value) -> bool {
    let Some(rules) = lib.get("rules").and_then(|r| r.as_array()) else {
        return true;
    };
    let os_name = current_mojang_os();
    let mut allowed = false;
    for rule in rules {
        let action = rule.get("action").and_then(|a| a.as_str()).unwrap_or("allow");
        let os_match = match rule.get("os").and_then(|o| o.get("name")).and_then(|n| n.as_str()) {
            Some(name) => name == os_name,
            None => true,
        };
        if os_match {
            allowed = action == "allow";
        }
    }
    allowed
}

/// Fast local check (<10ms) to verify whether client JAR, libraries, and all asset objects exist.
pub fn has_missing_version_files(mc_version: &str) -> bool {
    let root = get_lumina_root();
    let version_dir = root.join("versions").join(mc_version);
    let client_jar = version_dir.join(format!("{mc_version}.jar"));
    let json_path = version_dir.join(format!("{mc_version}.json"));

    if !client_jar.exists() || !json_path.exists() {
        return true;
    }

    let Ok(text) = std::fs::read_to_string(&json_path) else {
        return true;
    };
    let Ok(meta) = serde_json::from_str::<Value>(&text) else {
        return true;
    };

    // Check libraries
    let libraries_root = root.join("libraries");
    if let Some(libs) = meta.get("libraries").and_then(|l| l.as_array()) {
        for lib in libs {
            if !library_allowed_on_current_os(lib) {
                continue;
            }
            if let Some(path) = lib.pointer("/downloads/artifact/path").and_then(|p| p.as_str()) {
                if !libraries_root.join(path).exists() {
                    return true;
                }
            }
        }
    }

    // Check asset index and EVERY asset object
    if let Some(idx_id) = meta.pointer("/assetIndex/id").and_then(|v| v.as_str()) {
        let idx_path = root.join("assets").join("indexes").join(format!("{idx_id}.json"));
        if !idx_path.exists() {
            return true;
        }
        let Ok(idx_text) = std::fs::read_to_string(&idx_path) else {
            return true;
        };
        let Ok(idx_val) = serde_json::from_str::<Value>(&idx_text) else {
            return true;
        };
        let objects_dir = root.join("assets").join("objects");
        if let Some(objects) = idx_val.get("objects").and_then(|o| o.as_object()) {
            for (_name, obj) in objects {
                if let Some(hash) = obj.get("hash").and_then(|h| h.as_str()) {
                    if hash.len() >= 2 && !objects_dir.join(&hash[0..2]).join(hash).exists() {
                        return true;
                    }
                }
            }
        }
    }

    false
}

/// Download a single asset object with up to 4 attempts, backoff, and atomic write.
async fn download_asset_with_retry(
    client: &Client,
    official_url: &str,
    dest: &PathBuf,
    mirror: &str,
) -> bool {
    if dest.exists() {
        return true;
    }
    if let Some(p) = dest.parent() {
        let _ = fs::create_dir_all(p).await;
    }

    let urls = [
        rewrite_url(official_url, mirror),
        official_url.to_string(),
        official_url.to_string(),
        rewrite_url(official_url, mirror),
    ];

    for (attempt, url) in urls.iter().enumerate() {
        if attempt > 0 {
            tokio::time::sleep(Duration::from_millis(250 * attempt as u64)).await;
        }
        if let Ok(resp) = client.get(url).send().await {
            if resp.status().is_success() {
                if let Ok(bytes) = resp.bytes().await {
                    if !bytes.is_empty() {
                        let tmp = dest.with_extension("tmp");
                        if fs::write(&tmp, &bytes).await.is_ok()
                            && fs::rename(&tmp, dest).await.is_ok()
                        {
                            return true;
                        }
                    }
                }
            }
        }
    }
    false
}

/// Download a complete Minecraft version: version JSON, client JAR, Libraries, and ALL Assets.
pub async fn install_minecraft_version(
    app: &AppHandle,
    mc_version: &str,
    mirror: &str,
) -> Result<String, String> {
    // Prevent duplicate concurrent installs (e.g. clicking Create + Launch immediately)
    let _guard = INSTALL_LOCK.lock().await;
    let manifest = fetch_version_manifest(mirror).await?;
    let entry = manifest
        .versions
        .into_iter()
        .find(|v| v.id == mc_version)
        .ok_or_else(|| format!("未在清单中找到 Minecraft 版本: {mc_version}"))?;

    let root = get_lumina_root();
    let version_dir = root.join("versions").join(mc_version);
    fs::create_dir_all(&version_dir)
        .await
        .map_err(|e| format!("创建版本目录失败: {e}"))?;

    let client = &*DOWNLOAD_CLIENT;

    // 1. Fetch & save version JSON
    let meta_task_id = format!("meta-{mc_version}");
    let _ = app.emit(
        "download-progress",
        DownloadProgressEvent {
            task_id: meta_task_id.clone(),
            title: format!("Minecraft {mc_version} 版本元数据"),
            subtitle: Some("正在校验并拉取版本配置...".to_string()),
            progress: 20,
            speed_mbps: 0.0,
            status: "downloading".to_string(),
        },
    );
    let json_path = version_dir.join(format!("{mc_version}.json"));
    let version_json_text = if json_path.exists() {
        fs::read_to_string(&json_path)
            .await
            .map_err(|e| format!("读取本地版本 JSON 失败: {e}"))?
    } else {
        let json_url = rewrite_url(&entry.url, mirror);
        let text = match client.get(&json_url).send().await {
            Ok(r) if r.status().is_success() => r.text().await.map_err(|e| e.to_string())?,
            _ => client
                .get(&entry.url)
                .send()
                .await
                .map_err(|e| format!("拉取版本元数据失败: {e}"))?
                .text()
                .await
                .map_err(|e| e.to_string())?,
        };
        fs::write(&json_path, &text)
            .await
            .map_err(|e| format!("写入版本 JSON 失败: {e}"))?;
        text
    };

    let meta: Value =
        serde_json::from_str(&version_json_text).map_err(|e| format!("解析版本 JSON 失败: {e}"))?;

    let _ = app.emit(
        "download-progress",
        DownloadProgressEvent {
            task_id: meta_task_id,
            title: format!("Minecraft {mc_version} 版本元数据"),
            subtitle: Some("版本元数据就绪".to_string()),
            progress: 100,
            speed_mbps: 0.0,
            status: "completed".to_string(),
        },
    );

    // 2. Download Client JAR
    if let Some(client_dl) = meta.pointer("/downloads/client") {
        let url = client_dl["url"].as_str().ok_or("缺少 client.jar 下载地址")?;
        let sha1 = client_dl["sha1"].as_str();
        let client_jar = version_dir.join(format!("{mc_version}.jar"));
        download_verified_file(
            app,
            &format!("client-{mc_version}"),
            &format!("Minecraft {mc_version} 核心 JAR"),
            url,
            &client_jar,
            sha1,
            mirror,
        )
        .await?;
    }

    // 3. Download OS-compatible Libraries concurrently
    let libraries_root = root.join("libraries");
    let mut lib_tasks: Vec<(String, PathBuf, Option<String>)> = Vec::new();

    if let Some(libs) = meta.get("libraries").and_then(|l| l.as_array()) {
        for lib in libs {
            if !library_allowed_on_current_os(lib) {
                continue;
            }
            if let Some(artifact) = lib.pointer("/downloads/artifact") {
                if let (Some(url), Some(path)) = (
                    artifact.get("url").and_then(|u| u.as_str()),
                    artifact.get("path").and_then(|p| p.as_str()),
                ) {
                    let sha1 = artifact
                        .get("sha1")
                        .and_then(|s| s.as_str())
                        .map(|s| s.to_string());
                    lib_tasks.push((url.to_string(), libraries_root.join(path), sha1));
                }
            }
        }
    }

    let total_libs = lib_tasks.len();
    if total_libs > 0 {
        let lib_task_id = format!("libs-{mc_version}");
        let lib_title = format!("Minecraft {mc_version} 依赖库");
        let _ = app.emit(
            "download-progress",
            DownloadProgressEvent {
                task_id: lib_task_id.clone(),
                title: lib_title.clone(),
                subtitle: Some(format!("正在校验/下载依赖库 (0/{total_libs})")),
                progress: 1,
                speed_mbps: 0.0,
                status: "downloading".to_string(),
            },
        );

        let done_libs = Arc::new(AtomicUsize::new(0));
        let bytes_libs = Arc::new(AtomicU64::new(0));
        let start_libs = Instant::now();
        let last_emit = Arc::new(StdMutex::new(Instant::now()));
        let app_ref = app.clone();
        let mirror_owned = mirror.to_string();

        let lib_results: Vec<Result<(), String>> = stream::iter(lib_tasks)
            .map(|(url, dest, sha1)| {
                let app_c = app_ref.clone();
                let mir_c = mirror_owned.clone();
                let done_c = done_libs.clone();
                let bytes_c = bytes_libs.clone();
                let emit_c = last_emit.clone();
                let tid = lib_task_id.clone();
                let title_c = lib_title.clone();
                async move {
                    let dl_bytes =
                        download_verified_file_quiet(&url, &dest, sha1.as_deref(), &mir_c).await?;
                    bytes_c.fetch_add(dl_bytes, Ordering::Relaxed);
                    let done = done_c.fetch_add(1, Ordering::Relaxed) + 1;

                    let should_emit = if done == total_libs {
                        true
                    } else if let Ok(mut guard) = emit_c.lock() {
                        if guard.elapsed() >= Duration::from_millis(120) {
                            *guard = Instant::now();
                            true
                        } else {
                            false
                        }
                    } else {
                        false
                    };

                    if should_emit {
                        let elapsed = start_libs.elapsed().as_secs_f64().max(0.05);
                        let speed = (bytes_c.load(Ordering::Relaxed) as f64 / 1_048_576.0) / elapsed;
                        let pct = if done >= total_libs {
                            100
                        } else {
                            ((done as f64 / total_libs as f64) * 99.0).clamp(1.0, 99.0) as u8
                        };
                        let _ = app_c.emit(
                            "download-progress",
                            DownloadProgressEvent {
                                task_id: tid,
                                title: title_c,
                                subtitle: Some(if done >= total_libs {
                                    format!("全部 {total_libs} 个依赖库校验完成")
                                } else {
                                    format!("正在补全依赖库 ({done}/{total_libs})")
                                }),
                                progress: pct,
                                speed_mbps: speed,
                                status: if done >= total_libs {
                                    "completed".to_string()
                                } else {
                                    "downloading".to_string()
                                },
                            },
                        );
                    }
                    Ok(())
                }
            })
            .buffer_unordered(12)
            .collect()
            .await;

        let failed_libs = lib_results.into_iter().filter(|r| r.is_err()).count();
        if failed_libs > 0 {
            return Err(format!("有 {failed_libs} 个依赖库下载失败，请检查网络后重试"));
        }
    }

    // 4. Download Asset Index JSON + ALL missing Asset Objects with retry
    let mut total_assets = 0usize;
    if let Some(asset_idx) = meta.get("assetIndex") {
        if let (Some(idx_id), Some(idx_url)) = (
            asset_idx.get("id").and_then(|v| v.as_str()),
            asset_idx.get("url").and_then(|v| v.as_str()),
        ) {
            let indexes_dir = root.join("assets").join("indexes");
            let objects_dir = root.join("assets").join("objects");
            fs::create_dir_all(&indexes_dir).await.map_err(|e| e.to_string())?;
            fs::create_dir_all(&objects_dir).await.map_err(|e| e.to_string())?;

            let idx_path = indexes_dir.join(format!("{idx_id}.json"));
            let idx_text = if idx_path.exists() {
                fs::read_to_string(&idx_path).await.map_err(|e| e.to_string())?
            } else {
                let rewritten = rewrite_url(idx_url, mirror);
                let text = match client.get(&rewritten).send().await {
                    Ok(r) if r.status().is_success() => r.text().await.map_err(|e| e.to_string())?,
                    _ => client
                        .get(idx_url)
                        .send()
                        .await
                        .map_err(|e| format!("拉取资源索引失败: {e}"))?
                        .text()
                        .await
                        .map_err(|e| e.to_string())?,
                };
                fs::write(&idx_path, &text).await.map_err(|e| e.to_string())?;
                text
            };

            if let Ok(idx_val) = serde_json::from_str::<Value>(&idx_text) {
                if let Some(objects) = idx_val.get("objects").and_then(|o| o.as_object()) {
                    let mut missing_assets: Vec<(String, PathBuf)> = Vec::new();
                    for (_name, obj) in objects {
                        if let Some(hash) = obj.get("hash").and_then(|h| h.as_str()) {
                            if hash.len() >= 2 {
                                let prefix = &hash[0..2];
                                let dest = objects_dir.join(prefix).join(hash);
                                if !dest.exists() {
                                    let url = format!(
                                        "https://resources.download.minecraft.net/{prefix}/{hash}"
                                    );
                                    missing_assets.push((url, dest));
                                }
                            }
                        }
                    }

                    total_assets = missing_assets.len();
                    if total_assets == 0 {
                        let _ = app.emit(
                            "download-progress",
                            DownloadProgressEvent {
                                task_id: format!("assets-{mc_version}"),
                                title: format!("Minecraft {mc_version} 游戏资产"),
                                subtitle: Some("本地资产已完整，无需重复下载".to_string()),
                                progress: 100,
                                speed_mbps: 0.0,
                                status: "completed".to_string(),
                            },
                        );
                    } else if total_assets > 0 {
                        let done_counter = Arc::new(AtomicUsize::new(0));
                        let fail_counter = Arc::new(AtomicUsize::new(0));
                        let last_asset_emit = Arc::new(StdMutex::new(Instant::now()));
                        let app_a = app.clone();
                        let mir_a = mirror.to_string();
                        let client_a = DOWNLOAD_CLIENT.clone();
                        let task_id = format!("assets-{mc_version}");
                        let asset_title = format!("Minecraft {mc_version} 游戏资产");

                        let _ = app.emit(
                            "download-progress",
                            DownloadProgressEvent {
                                task_id: task_id.clone(),
                                title: asset_title.clone(),
                                subtitle: Some(format!("正在下载资产对象 (0/{total_assets})")),
                                progress: 1,
                                speed_mbps: 0.0,
                                status: "downloading".to_string(),
                            },
                        );

                        stream::iter(missing_assets)
                            .map(|(url, dest)| {
                                let c = client_a.clone();
                                let mir = mir_a.clone();
                                let done_c = done_counter.clone();
                                let fail_c = fail_counter.clone();
                                let emit_c = last_asset_emit.clone();
                                let app_emit = app_a.clone();
                                let tid = task_id.clone();
                                let title_c = asset_title.clone();
                                async move {
                                    let ok = download_asset_with_retry(&c, &url, &dest, &mir).await;
                                    if !ok {
                                        fail_c.fetch_add(1, Ordering::Relaxed);
                                    }
                                    let done = done_c.fetch_add(1, Ordering::Relaxed) + 1;
                                    let should_emit = if done == total_assets {
                                        true
                                    } else if let Ok(mut guard) = emit_c.lock() {
                                        if guard.elapsed() >= Duration::from_millis(120) {
                                            *guard = Instant::now();
                                            true
                                        } else {
                                            false
                                        }
                                    } else {
                                        false
                                    };
                                    if should_emit {
                                        let pct = if done >= total_assets {
                                            100
                                        } else {
                                            ((done as f64 / total_assets as f64) * 99.0).clamp(1.0, 99.0) as u8
                                        };
                                        let _ = app_emit.emit(
                                            "download-progress",
                                            DownloadProgressEvent {
                                                task_id: tid,
                                                title: title_c,
                                                subtitle: Some(if done >= total_assets {
                                                    format!("全部 {total_assets} 个资产文件下载完成")
                                                } else {
                                                    format!("正在下载资产对象 ({done}/{total_assets})")
                                                }),
                                                progress: pct,
                                                speed_mbps: 0.0,
                                                status: if done >= total_assets {
                                                    "completed".to_string()
                                                } else {
                                                    "downloading".to_string()
                                                },
                                            },
                                        );
                                    }
                                }
                            })
                            .buffer_unordered(12)
                            .collect::<Vec<()>>()
                            .await;

                        let failed_assets = fail_counter.load(Ordering::Relaxed);
                        if failed_assets > 0 {
                            return Err(format!(
                                "有 {failed_assets} 个资产文件下载失败，请再次点击启动自动续传补全"
                            ));
                        }
                    }
                }
            }
        }
    }

    Ok(format!(
        "Minecraft {mc_version} 部署完成（{total_libs} 依赖库 + {total_assets} 新增资产）"
    ))
}
