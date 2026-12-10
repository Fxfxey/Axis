mod auth;
mod config;
mod downloader;
mod fs_ops;
mod install;
mod java;
mod launcher;
mod loaders;
mod mirrors;
mod models;
mod modpack;
mod mods;
mod saves;
mod store;

use auth::{DeviceCodeResponse, MinecraftAccountProfile, YggdrasilLoginResult};
use fs_ops::ImportedVersionInfo;
use loaders::LoaderInstallResult;
use models::{JavaRuntimeInfo, LaunchRequest, MirrorLatency, VersionManifest};
use modpack::{ModpackImportResult, ModpackPreview};
use mods::{LocalModInfo, ModUpdateInfo};
use saves::{LocalSaveInfo, SaveBackupResult};
use serde::Serialize;
use store::{ExtraScreenshotSource, LocalScreenshotEntry};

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
async fn fetch_loader_versions(
    mc_version: String,
    loader: String,
    mirror: String,
) -> Result<Vec<String>, String> {
    loaders::fetch_loader_versions(&mc_version, &loader, &mirror).await
}

#[tauri::command]
async fn install_mod_loader(
    app: tauri::AppHandle,
    mc_version: String,
    loader: String,
    loader_version: Option<String>,
    mirror: String,
    java_path: Option<String>,
) -> Result<LoaderInstallResult, String> {
    loaders::install_mod_loader(
        &app,
        &mc_version,
        &loader,
        loader_version.as_deref(),
        &mirror,
        java_path.as_deref(),
    )
    .await
}

#[tauri::command]
fn scan_java_runtimes() -> Vec<JavaRuntimeInfo> {
    java::scan_local_javas()
}

#[tauri::command]
async fn install_java_runtime(
    app: tauri::AppHandle,
    major: u32,
    mirror: String,
) -> Result<JavaRuntimeInfo, String> {
    java::install_java_runtime(&app, major, &mirror).await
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
async fn poll_ms_device_login(
    client_id: Option<String>,
    device_code: String,
    interval_secs: u64,
    expires_in_secs: u64,
) -> Result<MinecraftAccountProfile, String> {
    auth::poll_device_code_and_login(client_id, &device_code, interval_secs, expires_in_secs).await
}

#[tauri::command]
async fn refresh_ms_account(
    client_id: Option<String>,
    refresh_token: String,
) -> Result<MinecraftAccountProfile, String> {
    auth::refresh_ms_account(client_id, &refresh_token).await
}

#[tauri::command]
async fn complete_ms_token_exchange(
    ms_access_token: String,
) -> Result<MinecraftAccountProfile, String> {
    auth::exchange_ms_token_for_minecraft(&ms_access_token).await
}

#[tauri::command]
async fn ensure_authlib_injector(
    app: tauri::AppHandle,
    mirror: String,
) -> Result<String, String> {
    auth::ensure_authlib_injector(&app, &mirror).await
}

#[tauri::command]
async fn login_yggdrasil(
    app: tauri::AppHandle,
    api_root: String,
    username: String,
    password: String,
    mirror: String,
) -> Result<YggdrasilLoginResult, String> {
    auth::login_yggdrasil(&app, &api_root, &username, &password, &mirror).await
}

#[tauri::command]
fn get_config_dir() -> String {
    config::get_config_dir().to_string_lossy().to_string()
}

#[tauri::command]
fn load_config_file(name: String) -> Result<Option<String>, String> {
    config::load_config_file(&name)
}

#[tauri::command]
fn save_config_file(name: String, content: String) -> Result<(), String> {
    config::save_config_file(&name, &content)
}

#[tauri::command]
async fn download_mod_file(
    app: tauri::AppHandle,
    task_id: String,
    instance_id: String,
    external_dir_path: Option<String>,
    filename: String,
    url: String,
    sha1: Option<String>,
    mirror: String,
) -> Result<String, String> {
    mods::validate_safe_filename(&filename)?;
    let dest = launcher::resolve_instance_game_dir(&instance_id, external_dir_path.as_deref())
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
async fn scan_instance_mods(
    instance_id: String,
    external_dir_path: Option<String>,
) -> Result<Vec<LocalModInfo>, String> {
    tokio::task::spawn_blocking(move || {
        mods::scan_instance_mods(&instance_id, external_dir_path.as_deref())
    })
    .await
    .map_err(|e| format!("扫描模组线程异常: {e}"))?
}

#[tauri::command]
fn toggle_instance_mod(
    instance_id: String,
    external_dir_path: Option<String>,
    filename: String,
) -> Result<LocalModInfo, String> {
    mods::toggle_instance_mod(&instance_id, external_dir_path.as_deref(), &filename)
}

#[tauri::command]
fn delete_instance_mod(
    instance_id: String,
    external_dir_path: Option<String>,
    filename: String,
) -> Result<(), String> {
    mods::delete_instance_mod(&instance_id, external_dir_path.as_deref(), &filename)
}

#[tauri::command]
fn install_local_mod_bytes(
    instance_id: String,
    external_dir_path: Option<String>,
    filename: String,
    bytes: Vec<u8>,
) -> Result<LocalModInfo, String> {
    mods::install_local_mod_bytes(&instance_id, external_dir_path.as_deref(), &filename, &bytes)
}

#[tauri::command]
async fn check_mod_updates(
    hashes: Vec<String>,
    loader: String,
    mc_version: String,
) -> Result<Vec<ModUpdateInfo>, String> {
    mods::check_mod_updates(hashes, &loader, &mc_version).await
}

#[tauri::command]
async fn update_instance_mod(
    app: tauri::AppHandle,
    instance_id: String,
    external_dir_path: Option<String>,
    old_filename: String,
    new_filename: String,
    download_url: String,
    new_sha1: String,
    mirror: String,
) -> Result<LocalModInfo, String> {
    mods::update_instance_mod(
        &app,
        &instance_id,
        external_dir_path.as_deref(),
        &old_filename,
        &new_filename,
        &download_url,
        &new_sha1,
        &mirror,
    )
    .await
}

#[tauri::command]
async fn scan_instance_saves(
    instance_id: String,
    external_dir_path: Option<String>,
) -> Result<Vec<LocalSaveInfo>, String> {
    tokio::task::spawn_blocking(move || {
        saves::scan_instance_saves(&instance_id, external_dir_path.as_deref())
    })
    .await
    .map_err(|e| format!("扫描存档线程异常: {e}"))?
}

#[tauri::command]
async fn backup_instance_save(
    instance_id: String,
    external_dir_path: Option<String>,
    folder_name: String,
) -> Result<SaveBackupResult, String> {
    tokio::task::spawn_blocking(move || {
        saves::backup_instance_save(&instance_id, external_dir_path.as_deref(), &folder_name)
    })
    .await
    .map_err(|e| format!("备份线程异常: {e}"))?
}

#[tauri::command]
fn scan_local_screenshots(
    extra_sources: Option<Vec<ExtraScreenshotSource>>,
) -> Vec<LocalScreenshotEntry> {
    store::scan_local_screenshots(extra_sources)
}

#[tauri::command]
fn open_local_folder(path: String) -> Result<(), String> {
    fs_ops::open_local_folder(&path)
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    fs_ops::open_external_url(&url)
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
async fn inspect_modpack_path(file_path: String) -> Result<ModpackPreview, String> {
    tokio::task::spawn_blocking(move || modpack::inspect_modpack_path(&file_path))
        .await
        .map_err(|e| format!("解析整合包线程异常: {e}"))?
}

#[tauri::command]
async fn inspect_modpack_bytes(
    filename: String,
    bytes: Vec<u8>,
) -> Result<ModpackPreview, String> {
    tokio::task::spawn_blocking(move || modpack::inspect_modpack_bytes(&filename, &bytes))
        .await
        .map_err(|e| format!("解析整合包线程异常: {e}"))?
}

#[tauri::command]
async fn import_modpack_path(
    app: tauri::AppHandle,
    instance_id: String,
    file_path: String,
    mirror: String,
    java_path: Option<String>,
) -> Result<ModpackImportResult, String> {
    modpack::import_modpack_from_path(
        &app,
        &instance_id,
        &file_path,
        &mirror,
        java_path.as_deref(),
    )
    .await
}

#[tauri::command]
async fn import_modpack_bytes(
    app: tauri::AppHandle,
    instance_id: String,
    filename: String,
    bytes: Vec<u8>,
    mirror: String,
    java_path: Option<String>,
) -> Result<ModpackImportResult, String> {
    modpack::import_modpack_from_bytes(
        &app,
        &instance_id,
        &filename,
        bytes,
        &mirror,
        java_path.as_deref(),
    )
    .await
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
            fetch_loader_versions,
            install_mod_loader,
            scan_java_runtimes,
            install_java_runtime,
            launch_instance,
            stop_instance,
            start_ms_device_login,
            poll_ms_device_login,
            refresh_ms_account,
            complete_ms_token_exchange,
            ensure_authlib_injector,
            login_yggdrasil,
            get_config_dir,
            load_config_file,
            save_config_file,
            download_mod_file,
            install_minecraft_version,
            scan_instance_mods,
            toggle_instance_mod,
            delete_instance_mod,
            install_local_mod_bytes,
            check_mod_updates,
            update_instance_mod,
            scan_instance_saves,
            backup_instance_save,
            scan_local_screenshots,
            open_local_folder,
            open_external_url,
            scan_dot_minecraft,
            inspect_modpack_path,
            inspect_modpack_bytes,
            import_modpack_path,
            import_modpack_bytes,
            delete_instance_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running Axis Launcher");
}
