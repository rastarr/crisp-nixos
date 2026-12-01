# crisp-nixos

Crisp (crisp.chat) operator inbox as a native desktop app for NixOS. Built
with Tauri (Rust) + React. Not affiliated with Crisp IM SAS.

Reads your workspace conversations through the official Crisp REST API and
keeps them live through the RTM websocket API, so you can watch and answer
customer chats without opening app.crisp.chat in a browser.

## Features (v1)

- Conversation list with state filters (new / on-going / pending / resolved)
- Full message history per conversation
- Reply to visitors as an operator
- Mark conversations read, resolve conversations
- Live updates: RTM websocket handled **in Rust** (endpoint discovery +
  Engine.IO v4), independent of the webview
- All message types rendered: text, files/links, notes, and system events
  shown as quiet status lines instead of placeholders
- In-app window controls (hide to tray, quit) for window managers that draw
  no decorations; the window title carries the version
- System tray: closing the window keeps the app running (Show / Quit in the
  tray menu); needs `libayatana-appindicator`, bundled by the flake. Tray
  icon shows an unread badge and tooltip count.
- Desktop notifications for visitor messages that arrive while the window is
  hidden or on another conversation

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

## Updating

How you upgrade depends on how you installed:

| Install method | Update command |
| --- | --- |
| Flake input (recommended) | `nix flake update crisp-nixos` then your normal rebuild |
| `nix profile install` | `nix profile upgrade --refresh crisp-nixos` |
| `nix run github:...` | nothing to do, always latest |

The `--refresh` flag matters: `nix profile install` records a **locked**
flake commit, and plain `nix profile upgrade` re-evaluates that lock, so it
will happily reinstall the same version forever. `--refresh` re-resolves the
branch. This is standard Nix profile behaviour, not specific to this app.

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
$ nix profile install github:rastarr/crisp-nixos/v0.3.2
```

The flake-input path has no such caveat: `nix flake update crisp-nixos`
rewrites your own `flake.lock` and sees new tags immediately.

Because that is easy to miss, the app itself checks the GitHub releases feed
shortly after launch and shows a `vX.Y.Z available` chip when a newer release
exists, with the upgrade commands in its tooltip.

Releases are cut by pushing a `vX.Y.Z` tag; a workflow publishes the release
page automatically. Both `--refresh` upgrades and `nix flake update` see
tagged releases.

The app needs credentials on first launch. Copy `config.example.json` to
`~/.config/crisp-nixos/config.json`, fill in your plugin token keypair and
website id, and `chmod 600` it. The exact steps are in
[SETUP.md](SETUP.md) (takes ~5 minutes).

## Development

```console
$ nix develop           # drops you in a shell with node, cargo, GTK/webkit deps
$ npm install
$ npm run tauri dev     # hot-reloading dev app
```

Build the packaged binary:

```console
$ nix build             # result/bin/crisp-nixos
```

On non-NixOS Linux: install node, rustup, and the debian-style package
`libwebkit2gtk-4.1-dev` plus `build-essential`, then `npm install && npm run
tauri dev`.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Blank white window, `Failed to create GBM buffer` in logs | The app already forces `WEBKIT_DISABLE_DMABUF_RENDERER=1` (hybrid-GPU workaround). To fall back further: `WEBKIT_DISABLE_COMPOSITING_MODE=1 nix run .` |
| `Failed to load ayatana-appindicator3 or appindicator3 dynamic library` | Tray needs `libayatana-appindicator` on the library path. The flake bundles it; non-nix builds need the distro package (or the app still runs, just without a tray). |
| Conversations never load | Config missing or wrong; the error banner names the config path it tried. |
| RTM dot never green | Re-check token values; keep only one instance running. |

## Configuration

| Key          | Meaning                                       |
| ------------ | --------------------------------------------- |
| `identifier` | Marketplace plugin token identifier           |
| `key`        | Marketplace plugin token key                  |
| `website_id` | Crisp website (workspace) identifier          |

Credentials are read from `~/.config/crisp-nixos/config.json` (override the
path with the `CRISP_NIXOS_CONFIG` env var). The file never leaves your
machine except in requests to `api.crisp.chat` and `app.relay.crisp.chat`.
Never commit a real `config.json`; if a token leaks, roll it from the Crisp
Marketplace dashboard (Tokens page), which revokes the old one immediately.

Quota note: development tokens have a low daily REST quota (resettable on
your Marketplace dashboard). Live updates come over the RTM websocket, which
does not burn REST quota; the REST quota mostly funds loading history and
sending replies.

## Releases

Versions are tagged `vX.Y.Z` and kept in sync across `package.json`,
`src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, and `nix/package.nix`.
To cut a release: bump all four, commit, `git tag vX.Y.Z`, push both.

## Roadmap

See [CHECKLIST.md](CHECKLIST.md).

## License

MIT. See [LICENSE](LICENSE).
