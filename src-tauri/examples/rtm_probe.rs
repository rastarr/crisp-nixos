//! CLI probe for the Rust RTM client.
//! Usage: cargo run --example rtm_probe   (reads ~/.config/crisp-nixos/config.json)

use std::sync::Arc;
use std::time::Duration;

use crisp_nixos::{crisp, rtm};
use serde_json::Value;

struct PrintSink;

impl rtm::RtmSink for PrintSink {
    fn status(&self, status: &str, detail: Option<String>) {
        println!("[status] {status} {detail:?}");
    }
    fn activity(&self, payload: Value) {
        println!(
            "[activity] event session={} from={}",
            payload.get("session_id").and_then(Value::as_str).unwrap_or("?"),
            payload.get("from").and_then(Value::as_str).unwrap_or("?"),
        );
    }
}

#[tokio::main]
async fn main() {
    let cfg = crisp::load_config().expect("load config");
    let client = reqwest::Client::builder()
        .user_agent("crisp-nixos-probe")
        .build()
        .expect("client");
    let handle = tokio::spawn(rtm::run_forever(client, cfg, Arc::new(PrintSink)));
    tokio::time::sleep(Duration::from_secs(12)).await;
    handle.abort();
    println!("[done]");
}
