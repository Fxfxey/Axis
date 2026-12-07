use reqwest::Client;
use serde::{Deserialize, Serialize};

/// Default public client ID placeholder (users can override with their own Azure App Client ID).
const DEFAULT_CLIENT_ID: &str = "00000000402b5328";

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
    pub skin_url: Option<String>,
}

/// Step 1: Request Microsoft OAuth2 Device Code so the user can sign in via browser.
pub async fn request_device_code(client_id: Option<String>) -> Result<DeviceCodeResponse, String> {
    let cid = client_id.unwrap_or_else(|| DEFAULT_CLIENT_ID.to_string());
    let client = Client::builder()
        .user_agent("LuminaLauncher/0.3.0")
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .post("https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode")
        .form(&[
            ("client_id", cid.as_str()),
            ("scope", "XboxLive.signin offline_access"),
        ])
        .send()
        .await
        .map_err(|e| format!("请求微软设备码失败: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("微软 OAuth2 响应异常: {txt}"));
    }

    resp.json::<DeviceCodeResponse>()
        .await
        .map_err(|e| format!("解析设备码响应失败: {e}"))
}

/// Step 2: Exchange Microsoft Access Token -> Xbox Live -> XSTS -> Minecraft Token -> Profile.
pub async fn exchange_ms_token_for_minecraft(
    ms_access_token: &str,
) -> Result<MinecraftAccountProfile, String> {
    let client = Client::builder()
        .user_agent("LuminaLauncher/0.3.0")
        .build()
        .map_err(|e| e.to_string())?;

    // 2.1 Xbox Live Auth
    let xbl_res: serde_json::Value = client
        .post("https://user.auth.xboxlive.com/user/authenticate")
        .json(&serde_json::json!({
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
    let xsts_res: serde_json::Value = client
        .post("https://xsts.auth.xboxlive.com/xsts/authorize")
        .json(&serde_json::json!({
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

    let xsts_token = xsts_res["Token"]
        .as_str()
        .ok_or("未获取到 XSTS Token（请确认账号已绑定 Xbox 档案）")?;

    // 2.3 Minecraft Services Login
    let mc_res: serde_json::Value = client
        .post("https://api.minecraftservices.com/authentication/login_with_xbox")
        .json(&serde_json::json!({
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

    // 2.4 Fetch Minecraft Profile
    let profile: serde_json::Value = client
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
    let skin_url = profile["skins"][0]["url"].as_str().map(|s| s.to_string());

    Ok(MinecraftAccountProfile {
        username,
        uuid,
        access_token: mc_token,
        skin_url,
    })
}
