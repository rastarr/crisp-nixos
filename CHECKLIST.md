# CHECKLIST

Milestone tracker for crisp-nixos. Update status as work lands.

## v1 — usable inbox (current)

- [x] Scaffold Tauri 2 + React project
- [x] REST proxy in Rust (Basic auth, X-Crisp-Tier, envelope unwrapping)
- [x] Config loading from ~/.config/crisp-nixos/config.json
- [x] Conversation list + filters + load-more
- [x] Message history view
- [x] Operator text replies
- [x] Mark read / resolve
- [x] RTM websocket (Socket.IO v2) with polite backoff
- [x] `nix build` green (npm deps hash pinned)
- [x] Smoke test against a real token: list + reply verified live
      (2026-12-01, reply confirmed received in the Crisp web app)
- [x] First public commit pushed to github.com/rastarr/crisp-nixos
- [x] RTM websocket live — moved to Rust (Engine.IO v4 over
      tokio-tungstenite) after webview sockets kept failing; verified with
      `cargo run --example rtm_probe`: connected + authenticated
- [x] Message types rendered (event/note as system lines, file/animation/
      audio as links) instead of raw placeholders
- [x] In-app window controls (hide to tray / quit), version in window title
- [x] Tray unread badge (icon swap + tooltip count + count in window title)
- [x] Webview TLS: glib-networking's gnutls GIO module + CA bundle are now
      wired into the wrapper. Without them the webview had no HTTPS at all
      (broken avatars; also the true root cause of the original webview
      "websocket error"). Verified by screenshot: remote avatar renders.
- [x] Mark-read fixed: PATCH body must be {from:"user", origin:"chat"}
      (from:"operator" marks the opposite direction and returns 200 while
      changing nothing); list refreshed afterwards so counters update
- [x] Unread derives from unread.operator only; `visitor` is the visitor's
      own unseen count and must not flag the conversation
- [ ] README screenshot

## v2 — quality of life

- [x] Desktop notifications on new visitor messages
- [x] System tray with close-to-tray (2026-12-01)
- [ ] RTM fallback in Rust if webview-origin handshake is rejected
- [ ] Inline image rendering (attachments currently link out)
- [ ] Draft persistence per conversation
- [ ] Multi-page conversation loading (proper infinite scroll)
- [ ] Search conversations (REST search_query param)
- [ ] Production token scope guide (conversations + messages, read/write)

## v3 — packaging hardening

- [ ] Strip `devtools` feature from tauri dep (currently left on for
      release-build debugging of render/RTM issues)
- [ ] Desktop entry + icon (bundle.active currently off)
- [ ] aarch64-linux build verified in CI
- [ ] GitHub Actions: flake check + build on every push
- [ ] Release tags with `nix run github:rastarr/crisp-nixos/vX.Y.Z` support
      (process: bump 4 files — package.json, src-tauri/Cargo.toml,
      src-tauri/tauri.conf.json, nix/package.nix — commit, tag, push)
