#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod crisp;

use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WindowEvent,
};

struct AppState {
    config: Mutex<Option<crisp::Config>>,
    client: reqwest::Client,
}

/// Whether a tray icon could be created. Close-to-tray is only enabled when
/// a tray exists, otherwise closing would hide the window with no way back.
struct TrayAvailable(AtomicBool);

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

/// Tray creation panics rather than erroring when libayatana-appindicator3 is
/// missing (libappindicator-sys dlopen failure). Catch it so the app still
/// runs, just without a tray.
fn try_build_tray(app: &tauri::App) -> bool {
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| -> tauri::Result<()> {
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
    }));

    match result {
        Ok(Ok(())) => true,
        Ok(Err(e)) => {
            eprintln!("crisp-nixos: tray icon unavailable ({e}); close-to-tray disabled");
            false
        }
        Err(_) => {
            eprintln!(
                "crisp-nixos: tray icon unavailable (libayatana-appindicator3 not loadable); \
                 close-to-tray disabled. Install libayatana-appindicator to enable it."
            );
            false
        }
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
        .user_agent(concat!("crisp-nixos/", env!("CARGO_PKG_VERSION")))
        .build()
        .expect("failed to build HTTP client");

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(AppState {
            config: Mutex::new(None),
            client,
        })
        .manage(TrayAvailable(AtomicBool::new(false)))
        .invoke_handler(tauri::generate_handler![get_config, api_request])
        .setup(|app| {
            let ok = try_build_tray(app);
            app.state::<TrayAvailable>()
                .0
                .store(ok, Ordering::Relaxed);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window
                    .app_handle()
                    .state::<TrayAvailable>()
                    .0
                    .load(Ordering::Relaxed)
                {
                    let _ = window.hide();
                    api.prevent_close();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
