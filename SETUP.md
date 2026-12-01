# SETUP: Crisp credentials in 5 minutes

The app talks to Crisp as a "plugin" using the official REST + RTM APIs.
Auth is a plugin token keypair (`identifier` + `key`) plus your `website_id`
— not your Crisp login password. Here is how to get all three.

## 1. Create the plugin token

1. Open <https://marketplace.crisp.chat/> and sign up.
   Note: this is a separate Marketplace account, distinct from your main
   Crisp app account.
2. Go to **Plugins** and click **New Plugin**.
3. Pick the **Private** plugin type.
4. Name it (for example `crisp-nixos`) and hit **Create**.
5. On the plugin page open the **Tokens** tab and scroll to
   **Development Token**. Copy both values: `identifier` and `key`.

A development token works on all plugin-tier routes without scope
restrictions, but has a low daily REST quota. You can reset the quota on
demand from your Marketplace dashboard. A production token (scopes you
choose, higher quota) can be requested later from the same Tokens page.

## 2. Find your website_id

1. Open <https://app.crisp.chat/>.
2. Go to your workspace **Settings**, then **Website settings**.
3. The **Website ID** (a UUID) is shown on that page; it also appears in the
   chatbox setup code snippet.

## 3. Trust your workspace

The token only works against websites that trust your Marketplace account:

1. In the Marketplace, go to **Settings**.
2. Click **Add Trusted Workspace** and submit your `website_id`.
3. Sign in with your main Crisp app account credentials (and your 2FA code
   if you use one).

## 4. Write the config file

```console
$ mkdir -p ~/.config/crisp-nixos
$ cp config.example.json ~/.config/crisp-nixos/config.json
$ $EDITOR ~/.config/crisp-nixos/config.json
$ chmod 600 ~/.config/crisp-nixos/config.json
```

Fill in `identifier`, `key`, and `website_id` from the steps above.

## 5. Run

```console
$ nix run .        # from a checkout
```

The header dot turns green when the RTM websocket is authenticated. If the
app shows a config error, it names the path it tried — check that file
exists and is valid JSON.

## Security notes

- `~/.config/crisp-nixos/config.json` is gitignored in this repo. Never
  commit a real one.
- If a token leaks, roll it from the Marketplace **Tokens** page; the old
  pair is revoked immediately.
- The token grants access to the conversations of every website that trusts
  it. For personal use that is just your own workspace.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `HTTP 401 invalid_session` | Token pair wrong, or workspace not trusted (step 3). |
| `HTTP 429 / quota` errors | Daily dev-token quota spent; reset it on the Marketplace dashboard. |
| RTM dot never turns green | Re-check `identifier`/`key`; only one app instance may hold the socket at a time. |
| Conversations list empty | Wrong `website_id`, or the workspace has no conversations yet. |
