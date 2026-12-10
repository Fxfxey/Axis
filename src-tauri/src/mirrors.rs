use crate::downloader::DOWNLOAD_CLIENT;
use crate::models::{MirrorLatency, VersionManifest};
use std::time::{Duration, Instant};

pub const BMCLAPI_MANIFEST: &str =
    "https://bmclapi2.bangbang93.com/mc/game/version_manifest_v2.json";
pub const OFFICIAL_MANIFEST: &str =
    "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

/// Rewrite official Mojang & Mod Loader Maven URLs to BMCLAPI when mirror is enabled.
pub fn rewrite_url(url: &str, mirror: &str) -> String {
    if mirror != "BMCLAPI" {
        return url.to_string();
    }
    url.replace("https://launchermeta.mojang.com", "https://bmclapi2.bangbang93.com")
        .replace("https://launcher.mojang.com", "https://bmclapi2.bangbang93.com")
        .replace("https://piston-meta.mojang.com", "https://bmclapi2.bangbang93.com")
        .replace("https://piston-data.mojang.com", "https://bmclapi2.bangbang93.com")
        .replace("https://resources.download.minecraft.net", "https://bmclapi2.bangbang93.com/assets")
        .replace("https://libraries.minecraft.net", "https://bmclapi2.bangbang93.com/maven")
        .replace("https://maven.fabricmc.net", "https://bmclapi2.bangbang93.com/maven")
        .replace("https://meta.fabricmc.net", "https://bmclapi2.bangbang93.com/fabric-meta")
        .replace("https://maven.minecraftforge.net", "https://bmclapi2.bangbang93.com/maven")
        .replace("https://files.minecraftforge.net/maven", "https://bmclapi2.bangbang93.com/maven")
        .replace("https://maven.neoforged.net/releases", "https://bmclapi2.bangbang93.com/maven")
}

pub async fn ping_all_mirrors() -> Vec<MirrorLatency> {
    let targets = vec![
        ("BMCLAPI", "BMCLAPI 国内加速", BMCLAPI_MANIFEST),
        ("Official", "Mojang 官方源", OFFICIAL_MANIFEST),
    ];

    let mut results = Vec::new();
    for (id, name, url) in targets {
        let start = Instant::now();
        let resp = DOWNLOAD_CLIENT
            .head(url)
            .timeout(Duration::from_secs(6))
            .send()
            .await;
        match resp {
            Ok(r) if r.status().is_success() || r.status().is_redirection() => {
                results.push(MirrorLatency {
                    id: id.to_string(),
                    name: name.to_string(),
                    latency_ms: Some(start.elapsed().as_millis()),
                    ok: true,
                });
            }
            _ => {
                results.push(MirrorLatency {
                    id: id.to_string(),
                    name: name.to_string(),
                    latency_ms: None,
                    ok: false,
                });
            }
        }
    }
    results
}

pub async fn fetch_version_manifest(mirror: &str) -> Result<VersionManifest, String> {
    let primary = if mirror == "BMCLAPI" {
        BMCLAPI_MANIFEST
    } else {
        OFFICIAL_MANIFEST
    };

    match DOWNLOAD_CLIENT
        .get(primary)
        .timeout(Duration::from_secs(12))
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => resp
            .json::<VersionManifest>()
            .await
            .map_err(|e| format!("解析版本清单失败: {e}")),
        _ => DOWNLOAD_CLIENT
            .get(OFFICIAL_MANIFEST)
            .timeout(Duration::from_secs(12))
            .send()
            .await
            .map_err(|e| format!("拉取官方版本清单失败: {e}"))?
            .json::<VersionManifest>()
            .await
            .map_err(|e| format!("解析官方版本清单失败: {e}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rewrites_mojang_and_loader_urls_for_bmclapi() {
        assert_eq!(
            rewrite_url("https://libraries.minecraft.net/com/mojang/authlib.jar", "BMCLAPI"),
            "https://bmclapi2.bangbang93.com/maven/com/mojang/authlib.jar"
        );
        assert_eq!(
            rewrite_url("https://maven.fabricmc.net/net/fabricmc/loader.jar", "BMCLAPI"),
            "https://bmclapi2.bangbang93.com/maven/net/fabricmc/loader.jar"
        );
        assert_eq!(
            rewrite_url("https://libraries.minecraft.net/a.jar", "Official"),
            "https://libraries.minecraft.net/a.jar"
        );
    }
}
