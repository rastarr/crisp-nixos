//! Crisp RTM client, implemented over tokio-tungstenite so live updates do
//! not depend on the webview's WebSocket/CSP behaviour.
//!
//! Protocol: Engine.IO v4 framing over a raw websocket
//! (`/?EIO=4&transport=websocket`), with Socket.IO v5 packets nested inside
//! Engine.IO "message" packets:
//!   server "0{...}"      engine.io open       -> client sends "40" (connect)
//!   server "2"           engine.io ping       -> client sends "3" (pong)
//!   server "40{...}"     namespace connected  -> client sends authentication
//!   server "42[...]"     socket.io event      -> forwarded to the app

use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio_tungstenite::tungstenite::Message;

use crate::crisp;

const EVENTS: [&str; 3] = ["message:send", "message:received", "message:updated"];
const PACKET_SEP: char = '\u{1e}';

/// Callbacks into the app; keeps this module testable without a GUI.
pub trait RtmSink: Send + Sync + 'static {
    fn status(&self, status: &str, detail: Option<String>);
    fn activity(&self, payload: Value);
}

/// Connects, authenticates, forwards events, and reconnects with a backoff
/// that resets after every successful authentication.
pub async fn run_forever(client: reqwest::Client, cfg: crisp::Config, sink: Arc<dyn RtmSink>) {
    let mut backoff = 1u64;
    loop {
        sink.status("connecting", Some("connecting…".into()));
        let outcome = session(&client, &cfg, &sink).await;
        match outcome {
            Ok(()) => backoff = 1,
            Err(e) => {
                eprintln!("crisp-nixos: RTM: {e}");
                sink.status("offline", Some(e));
            }
        }
        tokio::time::sleep(Duration::from_secs(backoff)).await;
        backoff = (backoff * 2).min(30);
    }
}

async fn session(
    client: &reqwest::Client,
    cfg: &crisp::Config,
    sink: &Arc<dyn RtmSink>,
) -> Result<(), String> {
    let endpoints = crisp::request(client, cfg, "GET", "/plugin/connect/endpoints", None)
        .await
        .map_err(|e| format!("endpoint lookup failed: {e}"))?;
    let app_url = endpoints
        .get("socket")
        .and_then(|s| s.get("app"))
        .and_then(Value::as_str)
        .ok_or_else(|| "no socket endpoint in response".to_string())?;

    let ws_url = format!("{}/?EIO=4&transport=websocket", app_url.trim_end_matches('/'));
    let (mut ws, _) = tokio_tungstenite::connect_async(ws_url.as_str())
        .await
        .map_err(|e| format!("connect failed: {e}"))?;
    sink.status("connecting", Some("authenticating…".into()));

    while let Some(frame) = ws.next().await {
        let frame = frame.map_err(|e| format!("socket error: {e}"))?;
        let text = match frame {
            Message::Text(t) => t.to_string(),
            Message::Binary(b) => String::from_utf8_lossy(&b).into_owned(),
            Message::Ping(p) => {
                let _ = ws.send(Message::Pong(p)).await;
                continue;
            }
            Message::Close(_) => return Err("closed by server".into()),
            _ => continue,
        };

        for packet in text.split(PACKET_SEP) {
            if packet.is_empty() {
                continue;
            }
            let mut chars = packet.chars();
            let engine_type = chars.next().unwrap_or(' ');
            let data: String = chars.collect();
            match engine_type {
                '0' => {
                    // Engine.IO handshake done: connect the default namespace.
                    ws.send(Message::Text("40".into()))
                        .await
                        .map_err(|e| e.to_string())?;
                }
                '2' => {
                    ws.send(Message::Text("3".into()))
                        .await
                        .map_err(|e| e.to_string())?;
                }
                '1' => return Err("engine.io close".into()),
                '4' => {
                    let mut c = data.chars();
                    let sio_type = c.next().unwrap_or(' ');
                    let sio_data: String = c.collect();
                    match sio_type {
                        '0' => {
                            let auth = json!(["authentication", {
                                "username": cfg.identifier,
                                "password": cfg.key,
                                "tier": "plugin",
                                "events": EVENTS,
                            }]);
                            ws.send(Message::Text(format!("42{auth}").into()))
                                .await
                                .map_err(|e| e.to_string())?;
                        }
                        '2' => {
                            let Ok(v) = serde_json::from_str::<Value>(&sio_data) else {
                                continue;
                            };
                            let Some(arr) = v.as_array() else { continue };
                            let name = arr.first().and_then(Value::as_str).unwrap_or("");
                            match name {
                                "authenticated" => sink.status("online", None),
                                "unauthorized" => {
                                    return Err("authentication rejected".into())
                                }
                                other if EVENTS.contains(&other) => {
                                    if let Some(payload) = arr.get(1) {
                                        sink.activity(payload.clone());
                                    }
                                }
                                _ => {}
                            }
                        }
                        '4' => {
                            return Err(format!("socket.io connect error: {sio_data}"))
                        }
                        _ => {}
                    }
                }
                _ => {}
            }
        }
    }

    Err("socket closed".into())
}
