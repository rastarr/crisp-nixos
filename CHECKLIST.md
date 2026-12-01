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
- [ ] RTM websocket live (REST green; socket connection still failing
      on the dev box — in-app error detail added, awaiting console output)
- [ ] README screenshot

## v2 — quality of life

- [ ] RTM fallback in Rust if webview-origin handshake is rejected
      (rust-socketio with Engine.IO v3 / Socket.IO v2 protocol)
- [ ] Desktop notifications on new visitor messages
- [ ] Attachment + image message rendering (v1 shows a [type] placeholder)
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
