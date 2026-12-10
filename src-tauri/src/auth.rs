use crate::downloader::download_verified_file;
use crate::launcher::get_lumina_root;
use base64::prelude::{BASE64_STANDARD, BASE64_STANDARD_NO_PAD};
use base64::Engine;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::LazyLock;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::AppHandle;

/// Public Azure AD Client ID from Axolotl Launcher (supports /consumers/oauth2/v2.0/devicecode).
const DEFAULT_CLIENT_ID: &str = "c7104738-eff0-4fc9-a4ad-59e2c72ec691";

static AUTH_HTTP_CLIENT: LazyLock<Client> = LazyLock::new(|| {
    Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent("AxisLauncher/0.4.0")
        .build()
        .unwrap_or_default()
});

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceCodeResponse {
    pub user_code: String,
    pub device_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MinecraftAccountProfile {
    pub username: String,
    pub uuid: String,
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at_ms: Option<u64>,
    pub skin_url: Option<String>,
    pub skin_model: Option<String>,
    pub cape_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YggdrasilProfile {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YggdrasilLoginResult {
    pub access_token: String,
    pub client_token: String,
    pub server_url: String,
    pub server_name: String,
    pub selected_profile: YggdrasilProfile,
    pub available_profiles: Vec<YggdrasilProfile>,
    pub injector_path: String,
    pub skin_url: Option<String>,
    pub skin_model: Option<String>,
    pub cape_url: Option<String>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Fetch a remote PNG texture and convert to a CORS-free `data:image/png;base64,...` URL
/// so WebGL `skinview3d` can always render it without cross-origin failures.
async fn fetch_texture_as_data_url(url: &str) -> Option<String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return None;
    }
    let resp = AUTH_HTTP_CLIENT.get(trimmed).send().await.ok()?;
    if !resp.status().is_success() {
        return Some(trimmed.to_string());
    }
    let bytes = resp.bytes().await.ok()?;
    if bytes.is_empty() {
        return Some(trimmed.to_string());
    }
    let b64 = BASE64_STANDARD.encode(&bytes);
    Some(format!("data:image/png;base64,{b64}"))
}

/// Step 1: Request Microsoft OAuth2 Device Code (aligned with Axolotl `device_login_begin`).
pub async fn request_device_code(client_id: Option<String>) -> Result<DeviceCodeResponse, String> {
    let cid = client_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_CLIENT_ID.to_string());

    let resp = AUTH_HTTP_CLIENT
        .post("https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode")
        .header("Accept", "application/json")
        .form(&[
            ("client_id", cid.as_str()),
            ("scope", "XboxLive.signin offline_access"),
        ])
        .send()
        .await
        .map_err(|e| format!("请求微软设备码失败: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_msg = resp
            .json::<Value>()
            .await
            .ok()
            .and_then(|v| {
                v["error_description"]
                    .as_str()
                    .or_else(|| v["error"].as_str())
                    .map(|s| s.to_string())
            })
            .unwrap_or_else(|| format!("HTTP {status}"));
        return Err(format!("微软 OAuth2 响应异常: {err_msg}"));
    }

    resp.json::<DeviceCodeResponse>()
        .await
        .map_err(|e| format!("解析设备码响应失败: {e}"))
}

/// Step 1.5: Poll Microsoft OAuth2 device code token endpoint until user completes browser sign-in,
/// then automatically execute `XBL -> XSTS -> Minecraft Token -> Profile`.
pub async fn poll_device_code_and_login(
    client_id: Option<String>,
    device_code: &str,
    interval_secs: u64,
    expires_in_secs: u64,
) -> Result<MinecraftAccountProfile, String> {
    let cid = client_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_CLIENT_ID.to_string());

    let mut sleep_secs = interval_secs.clamp(3, 15);
    let deadline = tokio::time::Instant::now() + Duration::from_secs(expires_in_secs.clamp(60, 900));

    loop {
        if tokio::time::Instant::now() >= deadline {
            return Err("微软设备码已过期，请重新点击登录".to_string());
        }
        tokio::time::sleep(Duration::from_secs(sleep_secs)).await;

        let resp = AUTH_HTTP_CLIENT
            .post("https://login.microsoftonline.com/consumers/oauth2/v2.0/token")
            .header("Accept", "application/json")
            .form(&[
                ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
                ("client_id", cid.as_str()),
                ("device_code", device_code),
            ])
            .send()
            .await
            .map_err(|e| format!("轮询微软登录状态失败: {e}"))?;

        let status = resp.status();
        let val: Value = resp
            .json()
            .await
            .map_err(|e| format!("解析微软令牌响应失败: {e}"))?;

        if status.is_success() {
            let ms_access = val["access_token"]
                .as_str()
                .ok_or("未返回 Microsoft access_token")?;
            let ms_refresh = val["refresh_token"].as_str().map(|s| s.to_string());
            let mut profile = exchange_ms_token_for_minecraft(ms_access).await?;
            profile.refresh_token = ms_refresh;
            return Ok(profile);
        }

        let err_code = val["error"].as_str().unwrap_or("unknown");
        match err_code {
            "authorization_pending" => continue,
            "slow_down" => {
                sleep_secs = (sleep_secs + 5).min(20);
                continue;
            }
            "authorization_declined" => {
                return Err("用户取消了微软账号授权".to_string());
            }
            "expired_token" => {
                return Err("微软设备码已超时，请重新获取".to_string());
            }
            _ => {
                let desc = val["error_description"].as_str().unwrap_or(err_code);
                return Err(format!("微软登录失败: {desc}"));
            }
        }
    }
}

/// Silently refresh Microsoft OAuth2 token using stored `refresh_token` and re-exchange for Minecraft token.
pub async fn refresh_ms_account(
    client_id: Option<String>,
    refresh_token: &str,
) -> Result<MinecraftAccountProfile, String> {
    let cid = client_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_CLIENT_ID.to_string());

    let resp = AUTH_HTTP_CLIENT
        .post("https://login.microsoftonline.com/consumers/oauth2/v2.0/token")
        .header("Accept", "application/json")
        .form(&[
            ("grant_type", "refresh_token"),
            ("client_id", cid.as_str()),
            ("refresh_token", refresh_token),
            ("scope", "XboxLive.signin offline_access"),
        ])
        .send()
        .await
        .map_err(|e| format!("静默续期微软令牌失败: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_msg = resp
            .json::<Value>()
            .await
            .ok()
            .and_then(|v| {
                v["error_description"]
                    .as_str()
                    .or_else(|| v["error"].as_str())
                    .map(|s| s.to_string())
            })
            .unwrap_or_else(|| format!("HTTP {status}"));
        return Err(format!("微软令牌续期失败（请重新登录）: {err_msg}"));
    }

    let val: Value = resp.json().await.map_err(|e| e.to_string())?;
    let ms_access = val["access_token"]
        .as_str()
        .ok_or("续期响应缺少 access_token")?;
    let new_refresh = val["refresh_token"]
        .as_str()
        .map(|s| s.to_string())
        .unwrap_or_else(|| refresh_token.to_string());

    let mut profile = exchange_ms_token_for_minecraft(ms_access).await?;
    profile.refresh_token = Some(new_refresh);
    Ok(profile)
}

/// Step 2: Exchange Microsoft Access Token -> Xbox Live -> XSTS -> Minecraft Token -> Profile (+ Skin & Cape).
pub async fn exchange_ms_token_for_minecraft(
    ms_access_token: &str,
) -> Result<MinecraftAccountProfile, String> {
    // 2.1 Xbox Live Auth
    let xbl_res: Value = AUTH_HTTP_CLIENT
        .post("https://user.auth.xboxlive.com/user/authenticate")
        .json(&json!({
            "Properties": {
                "AuthMethod": "RPS",
                "SiteName": "user.auth.xboxlive.com",
                "RpsTicket": format!("d={ms_access_token}")
            },
            "RelyingParty": "http://auth.xboxlive.com",
            "TokenType": "JWT"
        }))
        .send()
        .await
        .map_err(|e| format!("Xbox Live 认证失败: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let xbl_token = xbl_res["Token"]
        .as_str()
        .ok_or("未获取到 XBL Token")?;
    let uhs = xbl_res["DisplayClaims"]["xui"][0]["uhs"]
        .as_str()
        .ok_or("未获取到 XBL UHS")?;

    // 2.2 XSTS Auth
    let xsts_res: Value = AUTH_HTTP_CLIENT
        .post("https://xsts.auth.xboxlive.com/xsts/authorize")
        .json(&json!({
            "Properties": {
                "SandboxId": "RETAIL",
                "UserTokens": [xbl_token]
            },
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT"
        }))
        .send()
        .await
        .map_err(|e| format!("XSTS 认证失败: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    if let Some(xerr) = xsts_res.get("XErr").and_then(|v| v.as_u64()) {
        let hint = match xerr {
            2148916233 => "该微软账号尚未创建 Xbox 档案，请先登录 xbox.com 创建",
            2148916238 => "该账号属于未成年人账号，需由家长将其加入微软家庭组",
            _ => "XSTS 授权被拒绝",
        };
        return Err(format!("{hint} (XErr={xerr})"));
    }

    let xsts_token = xsts_res["Token"]
        .as_str()
        .ok_or("未获取到 XSTS Token（请确认账号已绑定 Xbox 档案）")?;

    // 2.3 Minecraft Services Login
    let mc_res: Value = AUTH_HTTP_CLIENT
        .post("https://api.minecraftservices.com/authentication/login_with_xbox")
        .json(&json!({
            "identityToken": format!("XBL3.0 x={uhs};{xsts_token}")
        }))
        .send()
        .await
        .map_err(|e| format!("Minecraft 登录失败: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let mc_token = mc_res["access_token"]
        .as_str()
        .ok_or("未获取到 Minecraft Access Token")?
        .to_string();
    let mc_expires_in = mc_res["expires_in"].as_u64().unwrap_or(86400);

    // 2.4 Fetch Minecraft Profile (username, UUID, active skin + variant, active cape)
    let profile: Value = AUTH_HTTP_CLIENT
        .get("https://api.minecraftservices.com/minecraft/profile")
        .bearer_auth(&mc_token)
        .send()
        .await
        .map_err(|e| format!("拉取正版角色档案失败: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let username = profile["name"]
        .as_str()
        .ok_or("该微软账号尚未拥有 Minecraft Java 版")?
        .to_string();
    let uuid = profile["id"].as_str().unwrap_or_default().to_string();

    let active_skin = profile["skins"].as_array().and_then(|arr| {
        arr.iter()
            .find(|s| s["state"].as_str().map(|st| st.eq_ignore_ascii_case("ACTIVE")).unwrap_or(false))
            .or_else(|| arr.first())
    });
    let raw_skin_url = active_skin.and_then(|s| s["url"].as_str());
    let skin_model = active_skin
        .and_then(|s| s["variant"].as_str())
        .map(|v| {
            if v.eq_ignore_ascii_case("SLIM") {
                "slim".to_string()
            } else {
                "default".to_string()
            }
        });

    let active_cape = profile["capes"].as_array().and_then(|arr| {
        arr.iter()
            .find(|c| c["state"].as_str().map(|st| st.eq_ignore_ascii_case("ACTIVE")).unwrap_or(false))
    });
    let raw_cape_url = active_cape.and_then(|c| c["url"].as_str());

    let skin_url = match raw_skin_url {
        Some(u) => fetch_texture_as_data_url(u).await,
        None => None,
    };
    let cape_url = match raw_cape_url {
        Some(u) => fetch_texture_as_data_url(u).await,
        None => None,
    };

    Ok(MinecraftAccountProfile {
        username,
        uuid,
        access_token: mc_token,
        refresh_token: None,
        expires_at_ms: Some(now_ms() + mc_expires_in * 1000),
        skin_url,
        skin_model,
        cape_url,
    })
}

/// Ensure `.lumina/authlib-injector.jar` is downloaded from BMCLAPI or official mirror.
pub async fn ensure_authlib_injector(app: &AppHandle, mirror: &str) -> Result<String, String> {
    let dest = get_lumina_root().join("authlib-injector.jar");
    if dest.exists() && std::fs::metadata(&dest).map(|m| m.len() > 100_000).unwrap_or(false) {
        return Ok(dest.to_string_lossy().to_string());
    }

    let meta_urls = if mirror == "BMCLAPI" {
        [
            "https://bmclapi2.bangbang93.com/mirrors/authlib-injector/artifact/latest.json",
            "https://authlib-injector.yushi.moe/artifact/latest.json",
        ]
    } else {
        [
            "https://authlib-injector.yushi.moe/artifact/latest.json",
            "https://bmclapi2.bangbang93.com/mirrors/authlib-injector/artifact/latest.json",
        ]
    };

    let mut download_url = String::new();
    for url in meta_urls {
        if let Ok(resp) = AUTH_HTTP_CLIENT.get(url).send().await {
            if resp.status().is_success() {
                if let Ok(val) = resp.json::<Value>().await {
                    if let Some(dl) = val.get("download_url").and_then(|v| v.as_str()) {
                        download_url = dl.to_string();
                        break;
                    }
                }
            }
        }
    }

    if download_url.is_empty() {
        return Err("获取 authlib-injector 最新下载地址失败".to_string());
    }

    download_verified_file(
        app,
        "authlib-injector",
        "下载 Authlib-Injector 外置登录组件",
        &download_url,
        &dest,
        None,
        mirror,
    )
    .await?;

    Ok(dest.to_string_lossy().to_string())
}

/// Resolve Yggdrasil API root (supporting ALI header discovery + serverName metadata).
async fn resolve_yggdrasil_root(input_url: &str) -> (String, String) {
    let mut url = input_url.trim().trim_end_matches('/').to_string();
    if !url.starts_with("http://") && !url.starts_with("https://") {
        url = format!("https://{url}");
    }
    if let Ok(resp) = AUTH_HTTP_CLIENT.get(&url).send().await {
        if let Some(ali) = resp
            .headers()
            .get("x-authlib-injector-api-location")
            .and_then(|v| v.to_str().ok())
        {
            let resolved = if ali.starts_with("http://") || ali.starts_with("https://") {
                ali.to_string()
            } else if ali.starts_with('/') {
                if let Ok(parsed) = reqwest::Url::parse(&url) {
                    format!(
                        "{}://{}{}",
                        parsed.scheme(),
                        parsed.host_str().unwrap_or(""),
                        ali
                    )
                } else {
                    format!("{url}{ali}")
                }
            } else {
                format!("{url}/{ali}")
            };
            url = resolved.trim_end_matches('/').to_string();
        }
    }

    let fallback_name = reqwest::Url::parse(&url)
        .ok()
        .and_then(|u| u.host_str().map(|s| s.to_string()))
        .unwrap_or_else(|| "Yggdrasil".to_string());

    let mut server_name = fallback_name;
    if let Ok(resp) = AUTH_HTTP_CLIENT.get(&url).send().await {
        if resp.status().is_success() {
            if let Ok(val) = resp.json::<Value>().await {
                if let Some(name) = val
                    .pointer("/meta/serverName")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.trim().is_empty())
                {
                    server_name = name.to_string();
                }
            }
        }
    }

    (url, server_name)
}

/// Fetch Yggdrasil session profile and decode Base64 `textures` for SKIN (url + slim/default) and CAPE (url).
/// Adapted from Axolotl `yggdrasil.rs::fetch_yggdrasil_profile` with full CAPE support + CORS-free data URLs.
async fn fetch_yggdrasil_textures(
    api_root: &str,
    profile_id: &str,
) -> (Option<String>, Option<String>, Option<String>) {
    let simple_id = profile_id.replace('-', "");
    let url = format!("{api_root}/sessionserver/session/minecraft/profile/{simple_id}?unsigned=false");
    let Ok(resp) = AUTH_HTTP_CLIENT.get(&url).send().await else {
        return (None, None, None);
    };
    if !resp.status().is_success() {
        return (None, None, None);
    }
    let Ok(profile) = resp.json::<Value>().await else {
        return (None, None, None);
    };

    let encoded = profile
        .get("properties")
        .and_then(|p| p.as_array())
        .and_then(|arr| {
            arr.iter()
                .find(|prop| prop.get("name").and_then(|n| n.as_str()) == Some("textures"))
                .and_then(|prop| prop.get("value").and_then(|v| v.as_str()))
        });

    let Some(encoded_b64) = encoded else {
        return (None, None, None);
    };

    let decoded_bytes = BASE64_STANDARD
        .decode(encoded_b64)
        .or_else(|_| BASE64_STANDARD_NO_PAD.decode(encoded_b64));
    let Ok(bytes) = decoded_bytes else {
        return (None, None, None);
    };
    let Ok(payload) = serde_json::from_slice::<Value>(&bytes) else {
        return (None, None, None);
    };

    let raw_skin = payload.pointer("/textures/SKIN/url").and_then(|u| u.as_str());
    let skin_model = payload
        .pointer("/textures/SKIN/metadata/model")
        .and_then(|m| m.as_str())
        .map(|m| {
            if m.eq_ignore_ascii_case("slim") {
                "slim".to_string()
            } else {
                "default".to_string()
            }
        });
    let raw_cape = payload.pointer("/textures/CAPE/url").and_then(|u| u.as_str());

    let (skin_data, cape_data) = tokio::join!(
        async {
            match raw_skin {
                Some(u) => fetch_texture_as_data_url(u).await,
                None => None,
            }
        },
        async {
            match raw_cape {
                Some(u) => fetch_texture_as_data_url(u).await,
                None => None,
            }
        }
    );

    (skin_data, skin_model, cape_data)
}

/// Authenticate against LittleSkin or any Yggdrasil-compatible Authlib-Injector server,
/// and automatically fetch the character's SKIN & CAPE textures.
pub async fn login_yggdrasil(
    app: &AppHandle,
    api_root: &str,
    username: &str,
    password: &str,
    mirror: &str,
) -> Result<YggdrasilLoginResult, String> {
    let injector_path = ensure_authlib_injector(app, mirror).await?;
    let (server_url, server_name) = resolve_yggdrasil_root(api_root).await;
    let auth_endpoint = format!("{server_url}/authserver/authenticate");

    let resp = AUTH_HTTP_CLIENT
        .post(&auth_endpoint)
        .header("Accept-Language", "zh-CN")
        .json(&json!({
            "agent": { "name": "Minecraft", "version": 1 },
            "username": username,
            "password": password,
            "requestUser": true
        }))
        .send()
        .await
        .map_err(|e| format!("连接外置认证服务器失败: {e}"))?;

    let status = resp.status();
    let val: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析外置认证响应失败: {e}"))?;

    if !status.is_success() {
        let msg = val["errorMessage"]
            .as_str()
            .or_else(|| val["error"].as_str())
            .unwrap_or("用户名或密码错误");
        return Err(format!("外置登录失败: {msg}"));
    }

    let access_token = val["accessToken"]
        .as_str()
        .ok_or("响应缺少 accessToken")?
        .to_string();
    let client_token = val["clientToken"]
        .as_str()
        .unwrap_or("")
        .to_string();

    let available_profiles: Vec<YggdrasilProfile> = val["availableProfiles"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|p| {
                    Some(YggdrasilProfile {
                        id: p.get("id")?.as_str()?.to_string(),
                        name: p.get("name")?.as_str()?.to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let selected_profile = val
        .get("selectedProfile")
        .and_then(|p| {
            Some(YggdrasilProfile {
                id: p.get("id")?.as_str()?.to_string(),
                name: p.get("name")?.as_str()?.to_string(),
            })
        })
        .or_else(|| available_profiles.first().cloned())
        .ok_or("该外置账号尚未创建任何游戏角色，请先在皮肤站创建角色")?;

    // Fetch real skin + slim/classic variant + cape from Yggdrasil sessionserver
    let (skin_url, skin_model, cape_url) =
        fetch_yggdrasil_textures(&server_url, &selected_profile.id).await;

    Ok(YggdrasilLoginResult {
        access_token,
        client_token,
        server_url,
        server_name,
        selected_profile,
        available_profiles,
        injector_path,
        skin_url,
        skin_model,
        cape_url,
    })
}
