# crisp-nixos

Crisp (crisp.chat) operator inbox as a native desktop app for NixOS. Built
with Tauri 2 (Rust) + React. Not affiliated with Crisp IM SAS.

Reads your workspace conversations through the official Crisp REST API and
keeps them live through the RTM websocket, so you can watch and answer
customer chats without keeping app.crisp.chat open in a browser.

![crisp-nixos screenshot](docs/screenshot.png)

## Features

- Conversation list with state filters (pending / unresolved / resolved) and
  per-conversation operator unread markers
- Full message history; replies sent as an operator
- Mark conversations read automatically as you view them; resolve from the
  header
- Live updates: RTM websocket handled **in Rust** (endpoint discovery,
  Engine.IO v4, reconnect with backoff), independent of the webview
- Message rendering: text with bold/italic/code/links (opened in your browser),
  files and media as named links, system events as quiet status lines
- Visitor context: avatar (Crisp's own image, else a Gravatar derived from the
  email, else a letter tile), email, and `City, Country` from the visitor's
  geolocation
- System tray: closing the window keeps the app running (Show / Quit in the
  tray menu), the icon carries an unread badge and the tooltip/count in the
  window title shows the unread total
- In-app window controls (hide to tray, quit) for compositors that draw no
  window decorations
- Desktop notifications for visitor messages that arrive while the window is
  hidden or on another conversation
- Update awareness: a `vX.Y.Z available` chip appears when a newer release
  exists, with the upgrade commands in its tooltip

## Install (NixOS)

Recommended: add the flake as an input, so updates track new releases.

```nix
# flake.nix
inputs.crisp-nixos.url = "github:rastarr/crisp-nixos";

# in environment.systemPackages or home.packages:
inputs.crisp-nixos.packages.${pkgs.system}.default
```

Quick paths without touching your config:

```console
$ nix run github:rastarr/crisp-nixos            # always latest, no install
$ nix profile install github:rastarr/crisp-nixos
```

The app needs credentials on first launch: copy `config.example.json` to
`~/.config/crisp-nixos/config.json`, fill in your plugin token keypair and
website id, and `chmod 600` it. Step-by-step instructions are in
[SETUP.md](SETUP.md) (about 5 minutes).

## Updating

How you upgrade depends on how you installed:

| Install method | Update command |
| --- | --- |
| Flake input (recommended) | `nix flake update crisp-nixos` then your normal rebuild |
| `nix profile install` | `nix profile upgrade --refresh crisp-nixos` |
| `nix run github:...` | nothing to do, always latest |

The `--refresh` flag matters: `nix profile install` records a **locked**
flake commit, and plain `nix profile upgrade` re-evaluates that lock, so it
will happily reinstall the same version forever. This is standard Nix profile
behaviour, not specific to this app.

Observed caveat: Nix resolves a branch through GitHub's API, which serves a
cached branch head for a few minutes after a push. Upgrading within a minute
or two of a release can therefore re-lock the previous commit even with
`--refresh`. Two reliable options:

```console
# retry a few minutes after the release
$ nix flake metadata github:rastarr/crisp-nixos --refresh
$ nix profile upgrade --refresh crisp-nixos

# or install the exact tag (a brand-new tag is never cached)
$ nix profile remove crisp-nixos
$ nix profile install github:rastarr/crisp-nixos/vX.Y.Z
```

The flake-input path has no such caveat: `nix flake update crisp-nixos`
rewrites your own `flake.lock` and sees new tags immediately.

Because a pinned profile cannot surface new versions by itself, the app also
checks the GitHub releases feed shortly after launch and shows a
`vX.Y.Z available` chip when a newer release exists.

## Configuration

| Key          | Meaning                                       |
| ------------ | --------------------------------------------- |
| `identifier` | Marketplace plugin token identifier           |
| `key`        | Marketplace plugin token key                  |
| `website_id` | Crisp website (workspace) identifier          |

Read from `~/.config/crisp-nixos/config.json`; override the path with the
`CRISP_NIXOS_CONFIG` environment variable. Never commit a real `config.json`.
If a token leaks, roll it from the Crisp Marketplace dashboard (Tokens page),
which revokes the old pair immediately.

Quota note: development tokens have a low daily REST quota (resettable on your
Marketplace dashboard). Live updates come over the RTM websocket and do not
consume REST quota; the quota mostly funds loading history and sending
replies.

## Privacy

Network destinations the app contacts:

| Destination | When | Why |
| --- | --- | --- |
| `api.crisp.chat` | on demand | Crisp REST API (conversations, messages, replies) |
| `app.relay.crisp.chat` | continuously | Crisp RTM websocket for live updates |
| `api.github.com` | once per launch | update check against this repo's releases |
| `www.gravatar.com` | when an avatar is shown | Gravatar lookup by MD5 of the visitor's email, only when Crisp has no avatar for that contact |

The Gravatar lookup is the one third-party call involving customer data: the
MD5 of the email address, never the address itself, and only the hash is sent.
A config switch to disable it is tracked in [CHECKLIST.md](CHECKLIST.md).

## Development

```console
$ nix develop           # node, cargo, GTK/webkit, appindicator, glib-networking
$ npm install
$ npm run tauri dev     # hot-reloading dev app
```

Build the packaged binary:

```console
$ nix build             # result/bin/crisp-nixos
```

Tests and diagnostics:

```console
$ (cd src-tauri && cargo test)                  # version comparison
$ (cd src-tauri && cargo run --example rtm_probe)  # live RTM connect, prints events
```

On non-NixOS Linux: install node, rustup, `libwebkit2gtk-4.1-dev`,
`libayatana-appindicator3-dev`, `glib-networking` and `build-essential`, then
`npm install && npm run tauri dev`.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Blank white window, `Failed to create GBM buffer` in logs | The app already forces `WEBKIT_DISABLE_DMABUF_RENDERER=1` (hybrid-GPU workaround). To fall back further: `WEBKIT_DISABLE_COMPOSITING_MODE=1 nix run .` |
| `Failed to load ayatana-appindicator3 or appindicator3 dynamic library` | Tray needs `libayatana-appindicator`. The flake bundles it; non-nix builds need the distro package (the app still runs, just without a tray). |
| Remote images never load, links dead, odd websocket failures | The webview needs `glib-networking` (TLS GIO module) and a CA bundle. The flake wires both into the wrapper; non-nix builds must install `glib-networking`. |
| Conversations never load | Config missing or wrong; the error banner names the config path it tried. |
| Unread chip does not clear | It clears when you view the conversation (messages arriving while it is open are acknowledged automatically). If it persists, the PATCH may have failed — check stderr. |
| RTM dot never green | Re-check token values; keep only one instance running. |

## Releases

Versions are kept in sync across five places: `package.json`,
`package-lock.json` (via `npm install --package-lock-only`),
`src-tauri/Cargo.toml` (then `cargo generate-lockfile`),
`src-tauri/tauri.conf.json`, and `nix/package.nix`. The npm deps hash in
`nix/package.nix` must then be re-derived: set it to `lib.fakeHash`, build,
copy the `got:` hash back in.

To release: bump all five, commit, `git tag vX.Y.Z`, push both. A workflow
(`.github/workflows/release.yml`) publishes the GitHub release page with
generated notes on every tag.

## Roadmap

See [CHECKLIST.md](CHECKLIST.md).

## License

MIT. See [LICENSE](LICENSE).
