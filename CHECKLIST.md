# CHECKLIST

Milestone tracker for crisp-nixos. Update status as work lands.

## v1 — usable inbox (released, v0.3.x)

- [x] Scaffold Tauri 2 + React project
- [x] REST proxy in Rust (Basic auth, X-Crisp-Tier, envelope unwrapping)
- [x] Config loading from ~/.config/crisp-nixos/config.json
- [x] Conversation list + state filters + load-more
- [x] Message history view, operator replies, resolve
- [x] Mark read (PATCH `{from:"user", origin:"chat"}` — `from:"operator"`
      returns 200 but marks the opposite direction), counters refreshed after
- [x] Unread derives from `unread.operator` only; `visitor` is the visitor's
      own unseen count and must not flag the conversation
- [x] Live RTM in Rust (Engine.IO v4 over tokio-tungstenite), verified with
      `cargo run --example rtm_probe`
- [x] All message types rendered; markdown subset (bold/italic/code/links)
      with links opening in the system browser
- [x] In-app window controls (hide to tray / quit), version in window title
- [x] Tray unread badge (icon swap + tooltip + count in window title)
- [x] Webview TLS: glib-networking's gnutls GIO module + CA bundle in the
      wrapper. Without them the webview had no HTTPS at all (broken avatars;
      also the true root cause of the original webview "websocket error")
- [x] Visitor avatar (Crisp image → Gravatar by email MD5 → letter tile) and
      `City, Country` from `meta.device.geolocation`
- [x] README screenshot (docs/screenshot.png)
- [x] First public commit pushed to github.com/rastarr/crisp-nixos
- [x] `nix build` green; smoke tests against a live workspace throughout

## v2 — quality of life

- [x] Desktop notifications on new visitor messages
- [x] System tray with close-to-tray
- [x] Update check against GitHub releases + upgrade docs
- [ ] Config flag to disable the Gravatar lookup (privacy opt-out; see README
      Privacy section)
- [ ] Inline image rendering (attachments and animations currently link out)
- [ ] Currency hint from visitor country (e.g. TH → THB) beside the location
- [ ] Visitor local time (timezone offset already in the payload)
- [ ] Segment chips from `meta.segments` in the list
- [ ] Draft persistence per conversation
- [ ] Multi-page conversation loading (proper infinite scroll)
- [ ] Search conversations (REST search_query param)
- [ ] Production token scope guide (conversations + messages, read/write)

## v3 — packaging hardening

- [ ] Strip `devtools` feature from the tauri dependency
- [ ] Desktop entry + icon (`bundle.active` is currently false)
- [ ] aarch64-linux build verified
- [ ] GitHub Actions: `nix flake check` + build on every push
- [ ] Optional: prebuilt binary cache for the flake
