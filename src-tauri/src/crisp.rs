use base64::Engine;
use serde::{Deserialize, Serialize};

const API_BASE: &str = "https://api.crisp.chat/v1";

/// Marketplace plugin token keypair + website id.
/// Never commit the real config; see SETUP.md and config.example.json.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Config {
    pub identifier: String,
    pub key: String,
    pub website_id: String,
}

pub fn config_path() -> std::path::PathBuf {
    if let Ok(p) = std::env::var("CRISP_NIXOS_CONFIG") {
        return std::path::PathBuf::from(p);
    }
    dirs::config_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("crisp-nixos")
        .join("config.json")
}

pub fn load_config() -> Result<Config, String> {
    let path = config_path();
    let raw = std::fs::read_to_string(&path)
        .map_err(|_| format!("No config at {}. Copy config.example.json there and fill it in. See SETUP.md.", path.display()))?;
    let cfg: Config = serde_json::from_str(&raw).map_err(|e| format!("Invalid config JSON: {e}"))?;
    if cfg.identifier.is_empty() || cfg.key.is_empty() || cfg.website_id.is_empty() {
        return Err("config.json must define non-empty identifier, key, website_id".into());
    }
    Ok(cfg)
}

/// One REST call against api.crisp.chat with plugin-tier Basic auth.
/// Unwraps the `{ error, reason, data }` envelope: returns `data`, or Err(reason).
pub async fn request(
    client: &reqwest::Client,
    cfg: &Config,
    method: &str,
    path: &str,
    body: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    if !path.starts_with('/') {
        return Err("path must start with /".into());
    }
    let url = format!("{API_BASE}{path}");
    let basic = base64::engine::general_purpose::STANDARD
        .encode(format!("{}:{}", cfg.identifier, cfg.key));
    let method = reqwest::Method::from_bytes(method.as_bytes())
        .map_err(|_| format!("invalid HTTP method: {method}"))?;

    let mut req = client
        .request(method, &url)
        .header("Authorization", format!("Basic {basic}"))
        .header("X-Crisp-Tier", "plugin");
    if let Some(b) = body {
        req = req.json(&b);
    }

    let resp = req.send().await.map_err(|e| e.to_string())?;
    let status = resp.status();
    let payload: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("API returned non-JSON response (HTTP {status}): {e}"))?;

    let reason = payload
        .get("reason")
        .and_then(|v| v.as_str())
        .unwrap_or("unknown error");
    if !status.is_success() {
        return Err(format!("HTTP {status}: {reason}"));
    }
    if payload.get("error").and_then(|v| v.as_bool()).unwrap_or(false) {
        return Err(reason.to_string());
    }
    Ok(payload.get("data").cloned().unwrap_or(serde_json::Value::Null))
}
