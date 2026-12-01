#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod crisp;

use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WindowEvent,
};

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

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn main() {
    // Hybrid-GPU systems (e.g. AMD + NVIDIA + Intel) often fail WebKitGTK's
    // DMABUF renderer with "Failed to create GBM buffer" and a blank white
    // window. Force the shared-memory renderer unless explicitly overridden.
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }

    let client = reqwest::Client::builder()
        .user_agent("crisp-nixos/0.2.0")
        .build()
        .expect("failed to build HTTP client");

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(AppState {
            config: Mutex::new(None),
            client,
        })
        .invoke_handler(tauri::generate_handler![get_config, api_request])
        .setup(|app| {
            // Tray: click restores the window; menu offers Show/Quit.
            let show = MenuItem::with_id(app, "show", "Show", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;

            TrayIconBuilder::new()
                .tooltip("Crisp for NixOS")
                .icon(tauri::include_image!("icons/icon.png"))
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window hides to tray instead of exiting.
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
