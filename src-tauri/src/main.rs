#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, WindowEvent,
};

use crisp_nixos::{crisp, rtm, update};

struct AppState {
    config: Mutex<Option<crisp::Config>>,
    client: reqwest::Client,
}

/// Whether a tray icon could be created. Close-to-tray is only enabled when
/// a tray exists, otherwise closing would hide the window with no way back.
struct TrayAvailable(AtomicBool);

/// Live tray handle, so the frontend can update tooltip/icon for unread state.
struct TrayHandle(Mutex<Option<TrayIcon>>);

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

#[tauri::command]
fn window_hide(window: tauri::Window) {
    let _ = window.hide();
}

/// Open a web link in the system browser. Restricted to http(s) so the
/// webview cannot be tricked into launching arbitrary commands.
#[tauri::command]
fn open_url(url: String) {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return;
    }
    if let Err(e) = std::process::Command::new("xdg-open").arg(&url).spawn() {
        eprintln!("crisp-nixos: could not open {url}: {e}");
    }
}

#[tauri::command]
fn app_exit(app: tauri::AppHandle) {
    app.exit(0);
}

/// Tray reflects unread state: badge icon + tooltip with the count. The
/// window title carries the count too, so the state is visible even on
/// panels that cache tray pixmaps.
#[tauri::command]
fn set_unread(app: tauri::AppHandle, state: tauri::State<TrayHandle>, count: u32) {
    let base = format!("Crisp for NixOS v{}", env!("CARGO_PKG_VERSION"));

    if let Some(window) = app.get_webview_window("main") {
        let title = if count == 0 {
            base.clone()
        } else {
            format!("({count}) {base}")
        };
        if let Err(e) = window.set_title(&title) {
            eprintln!("crisp-nixos: set_title failed: {e}");
        }
    }

    let Ok(guard) = state.0.lock() else {
        eprintln!("crisp-nixos: tray state lock poisoned");
        return;
    };
    let Some(tray) = guard.as_ref() else {
        eprintln!("crisp-nixos: set_unread: no tray icon");
        return;
    };

    let tip = if count == 0 {
        base
    } else {
        format!("{base} — {count} unread")
    };
    if let Err(e) = tray.set_tooltip(Some(tip)) {
        eprintln!("crisp-nixos: tray tooltip failed: {e}");
    }

    let bytes: &[u8] = if count > 0 {
        include_bytes!("../icons/icon-unread.png")
    } else {
        include_bytes!("../icons/icon.png")
    };
    match tauri::image::Image::from_bytes(bytes) {
        Ok(img) => {
            if let Err(e) = tray.set_icon(Some(img)) {
                eprintln!("crisp-nixos: tray icon swap failed: {e}");
            }
        }
        Err(e) => eprintln!("crisp-nixos: tray icon decode failed: {e}"),
    }
}

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

struct AppSink {
    app: tauri::AppHandle,
}

impl rtm::RtmSink for AppSink {
    fn status(&self, status: &str, detail: Option<String>) {
        let _ = self.app.emit(
            "rtm-status",
            serde_json::json!({ "status": status, "detail": detail }),
        );
    }

    fn activity(&self, payload: serde_json::Value) {
        let _ = self.app.emit("rtm-activity", payload);
    }
}

/// Tray creation panics rather than erroring when libayatana-appindicator3 is
/// missing (libappindicator-sys dlopen failure). Catch it so the app still
/// runs, just without a tray.
fn try_build_tray(app: &tauri::App) -> Option<TrayIcon> {
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(
        || -> tauri::Result<TrayIcon> {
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
                .build(app)
        },
    ));

    match result {
        Ok(Ok(tray)) => Some(tray),
        Ok(Err(e)) => {
            eprintln!("crisp-nixos: tray icon unavailable ({e}); close-to-tray disabled");
            None
        }
        Err(_) => {
            eprintln!(
                "crisp-nixos: tray icon unavailable (libayatana-appindicator3 not loadable); \
                 close-to-tray disabled. Install libayatana-appindicator to enable it."
            );
            None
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
        .manage(TrayHandle(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![
            get_config,
            api_request,
            window_hide,
            open_url,
            app_exit,
            set_unread
        ])
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title(&format!(
                    "Crisp for NixOS v{}",
                    env!("CARGO_PKG_VERSION")
                ));
            }

            let tray = try_build_tray(app);
            app.state::<TrayAvailable>()
                .0
                .store(tray.is_some(), Ordering::Relaxed);
            if let Ok(mut guard) = app.state::<TrayHandle>().0.lock() {
                *guard = tray;
            }

            // RTM lives in Rust: no webview websocket/CSP involvement.
            let handle = app.handle().clone();
            let rtm_client = app.state::<AppState>().client.clone();
            tauri::async_runtime::spawn(async move {
                match crisp::load_config() {
                    Ok(cfg) => {
                        rtm::run_forever(
                            rtm_client,
                            cfg,
                            Arc::new(AppSink { app: handle.clone() }),
                        )
                        .await;
                    }
                    Err(e) => {
                        let _ = handle.emit(
                            "rtm-status",
                            serde_json::json!({ "status": "offline", "detail": e }),
                        );
                    }
                }
            });

            // Tell the user when a newer release exists. A profile install
            // pins a locked commit, so `nix profile upgrade` alone can never
            // surface new versions.
            let update_app = app.handle().clone();
            let update_client = app.state::<AppState>().client.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(5)).await;
                if let Some(latest) = update::latest_version(&update_client).await {
                    if update::is_newer(&latest, env!("CARGO_PKG_VERSION")) {
                        let _ = update_app.emit(
                            "update-available",
                            serde_json::json!({ "version": latest }),
                        );
                    }
                }
            });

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
