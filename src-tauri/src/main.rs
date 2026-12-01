#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod crisp;

use std::sync::Mutex;

struct AppState {
    config: Mutex<Option<crisp::Config>>,
    client: reqwest::Client,
}

fn ensure_config(state: &AppState) -> Result<crisp::Config, String> {
    let mut guard = state.config.lock().map_err(|e| e.to_string())?;
    if guard.is_none() {
        *guard = Some(crisp::load_config()?);
    }
    Ok(guard.as_ref().unwrap().clone())
}

#[tauri::command]
fn get_config(state: tauri::State<AppState>) -> Result<crisp::Config, String> {
    ensure_config(&state)
}

/// Proxied REST request so browser-CORS never applies to api.crisp.chat.
/// The frontend only ever talks to us; we attach auth headers here.
#[tauri::command]
async fn api_request(
    state: tauri::State<'_, AppState>,
    method: String,
    path: String,
    body: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    let cfg = ensure_config(&state)?;
    crisp::request(&state.client, &cfg, &method, &path, body).await
}

fn main() {
    // Hybrid-GPU systems (e.g. AMD + NVIDIA + Intel) often fail WebKitGTK's
    // DMABUF renderer with "Failed to create GBM buffer" and a blank white
    // window. Force the shared-memory renderer unless explicitly overridden.
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }

    let client = reqwest::Client::builder()
        .user_agent("crisp-nixos/0.1.0")
        .build()
        .expect("failed to build HTTP client");

    tauri::Builder::default()
        .manage(AppState {
            config: Mutex::new(None),
            client,
        })
        .invoke_handler(tauri::generate_handler![get_config, api_request])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
