mod auth;
mod downloader;
mod fs_ops;
mod install;
mod java;
mod launcher;
mod mirrors;
mod models;
mod store;

use auth::{DeviceCodeResponse, MinecraftAccountProfile};
use fs_ops::ImportedVersionInfo;
use models::{JavaRuntimeInfo, LaunchRequest, MirrorLatency, VersionManifest};
use serde::Serialize;
use store::LocalScreenshotEntry;

#[derive(Serialize)]
pub struct SystemSummary {
    pub os: String,
    pub arch: String,
    pub launcher_version: String,
    pub lumina_root: String,
}

#[tauri::command]
fn get_system_summary() -> SystemSummary {
    SystemSummary {
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        launcher_version: env!("CARGO_PKG_VERSION").to_string(),
        lumina_root: launcher::get_lumina_root().to_string_lossy().to_string(),
    }
}

#[tauri::command]
async fn ping_mirrors() -> Vec<MirrorLatency> {
    mirrors::ping_all_mirrors().await
}

#[tauri::command]
async fn fetch_mc_versions(mirror: String) -> Result<VersionManifest, String> {
    mirrors::fetch_version_manifest(&mirror).await
}

#[tauri::command]
fn scan_java_runtimes() -> Vec<JavaRuntimeInfo> {
    java::scan_local_javas()
}

#[tauri::command]
async fn launch_instance(app: tauri::AppHandle, req: LaunchRequest) -> Result<u32, String> {
    launcher::spawn_minecraft(app, req).await
}

#[tauri::command]
async fn start_ms_device_login(client_id: Option<String>) -> Result<DeviceCodeResponse, String> {
    auth::request_device_code(client_id).await
}

#[tauri::command]
async fn complete_ms_token_exchange(
    ms_access_token: String,
) -> Result<MinecraftAccountProfile, String> {
    auth::exchange_ms_token_for_minecraft(&ms_access_token).await
}

#[tauri::command]
async fn download_mod_file(
    app: tauri::AppHandle,
    task_id: String,
    instance_id: String,
    filename: String,
    url: String,
    sha1: Option<String>,
    mirror: String,
) -> Result<String, String> {
    let dest = launcher::get_lumina_root()
        .join("instances")
        .join(&instance_id)
        .join("mods")
        .join(&filename);
    downloader::download_verified_file(
        &app,
        &task_id,
        &filename,
        &url,
        &dest,
        sha1.as_deref(),
        &mirror,
    )
    .await?;
    Ok(dest.to_string_lossy().to_string())
}

#[tauri::command]
async fn install_minecraft_version(
    app: tauri::AppHandle,
    mc_version: String,
    mirror: String,
) -> Result<String, String> {
    install::install_minecraft_version(&app, &mc_version, &mirror).await
}

#[tauri::command]
fn scan_local_screenshots() -> Vec<LocalScreenshotEntry> {
    store::scan_local_screenshots()
}

#[tauri::command]
fn open_local_folder(path: String) -> Result<(), String> {
    fs_ops::open_local_folder(&path)
}

#[tauri::command]
fn scan_dot_minecraft(path: String) -> Result<Vec<ImportedVersionInfo>, String> {
    fs_ops::scan_dot_minecraft(&path)
}

#[tauri::command]
fn stop_instance(instance_id: String) -> Result<bool, String> {
    launcher::stop_minecraft_instance(&instance_id)
}

#[tauri::command]
fn delete_instance_folder(instance_id: String) -> Result<(), String> {
    fs_ops::delete_isolated_instance_folder(&instance_id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_system_summary,
            ping_mirrors,
            fetch_mc_versions,
            scan_java_runtimes,
            launch_instance,
            stop_instance,
            start_ms_device_login,
            complete_ms_token_exchange,
            download_mod_file,
            install_minecraft_version,
            scan_local_screenshots,
            open_local_folder,
            scan_dot_minecraft,
            delete_instance_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lumina Launcher");
}
