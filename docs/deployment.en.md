# Deployment

The plugin runs the media origin on the **daemon machine**, bound to loopback. A remote browser needs a reachable, trusted **HTTPS** endpoint for `/video/`; installing the plugin alone does not provision one.

## 1. Configure the origin

Every setting is optional. Without `$PASEO_HOME/streaming-video.json` (default `~/.paseo/streaming-video.json`) the plugin serves MP4 files under your home directory to a browser on the daemon machine.

| Key | Default | Meaning |
| --- | --- | --- |
| `allowedRoots` | `[home directory]` | Directories whose MP4 files may be prepared. Missing entries are skipped. |
| `port` | `9780`, or a free port if taken | Loopback media port. An explicit port never moves. |
| `publicBaseUrl` | derived from Paseo relay when `tunnel` is set | HTTPS origin (no path) that remote browsers open. `"relay"` forces the relay origin. |
| `localBaseUrl` | `http://127.0.0.1:<port>` | Loopback origin; used for links when there is no public origin. |
| `tunnel` | off | `{ "host": "<ssh host>", "remotePort": 18080, "sshPath": "...", "args": [] }` |
| `cacheDir` | `$PASEO_HOME/streaming-video-cache` | Private faststart remux cache. |
| `cacheBudget` | `2147483648` | Cache limit in bytes. |
| `ffmpegPath` / `ffprobePath` | `ffmpeg` / `ffprobe` on `PATH` (or `FFMPEG_PATH` / `FFPROBE_PATH`) | Explicit tool paths. |

On Windows, use JSON-escaped paths such as `"C:\\Users\\me\\Videos"`.

**Public origin resolution.** With `tunnel` set (or `publicBaseUrl: "relay"`), links use the relay already configured in Paseo, following Paseo's own precedence: `PASEO_RELAY_PUBLIC_ENDPOINT` / `daemon.relay.publicEndpoint`, then `PASEO_RELAY_ENDPOINT` / `daemon.relay.endpoint`; TLS from `publicUseTls` / `useTls` and the matching environment variables. It is re-read for every link, so changing the relay in Paseo needs no plugin reload. A disabled relay or the hosted `relay.paseo.sh` (which cannot serve plugin media) falls back to the loopback link; set `publicBaseUrl` explicitly in that case.

Remote HTTPS sessions use Secure cookies; loopback HTTP sessions do not. Neither origin enables CORS. The server never accepts arbitrary-path registration over HTTP; file preparation is a Paseo plugin RPC within `allowedRoots`.

```sh
paseo plugin install /absolute/path/to/paseo-streaming-video --json
```

## 2. Route HTTPS to the origin

### Recommended: shared gateway (VPS set up once)

On the self-hosted relay VPS, run once as root:

```sh
ssh-keygen -t ed25519 -f paseo_gw_ca -C paseo-gateway-ca   # on your own machine; keep the private key there
sudo sh gateway/install.sh paseo_gw_ca.pub                 # on the VPS
```

This creates the `paseo-gw` user (Unix-socket forwards only, no shell, no TCP listeners), trusts certificates signed by the CA, routes `https://<relay>/v/<serverId>/` to `/run/paseo-gw/<serverId>.sock`, enables HTTP/2, a per-IP connection limit, and an access log at `/var/log/nginx/paseo-gw.jsonl`.

Each new machine needs nothing on the VPS. Set `{"gateway": {}}` in `streaming-video.json`, or `{"gateway": {"proxy": "relay"}}` when port 22 is blocked (SSH then runs over `wss://<relay>/ssh`). Then:

1. Reload the plugin. `paseo plugin logs streaming-video` prints the device public key.
2. Sign it on the CA machine: `node gateway/sign.mjs paseo_gw_ca "<key line from the log>" > gateway_ed25519-cert.pub`. This wraps `ssh-keygen -s` with key ID = serverId, principal `paseo-gw`, 365 days, and port forwarding as the only permission.
3. Save the certificate as `$PASEO_HOME/streaming-video/gateway_ed25519-cert.pub` and reload the plugin.

The host and path come from the Paseo relay setting and `$PASEO_HOME/server-id`. If the tunnel is down, the panel shows a warning and a local link. Set `"lan": true` to also offer a direct same-network link. It listens on all interfaces, so allow it in the firewall only on trusted networks.

### Per-machine SSH tunnel

When the daemon and the HTTPS host are different machines, the plugin runs the reverse tunnel **itself** while it is enabled. It starts `ssh -NT -o BatchMode=yes -R 127.0.0.1:<remotePort>:127.0.0.1:<port> <host>` and restarts it with backoff (5 s up to 60 s). No systemd unit, launchd job or Windows scheduled task is needed; tunnel status appears in `paseo plugin logs streaming-video`.

`BatchMode` means the SSH host must work non-interactively: key authentication without a passphrase prompt (or an agent), and an already accepted host key. Add the host to your SSH config (`~/.ssh/config`; on Windows `%USERPROFILE%\.ssh\config`) and run `ssh paseo-video-tunnel true` once by hand to accept the host key:

```sshconfig
Host paseo-video-tunnel
    HostName relay.example.com
    User paseo-video
    IdentityFile ~/.ssh/paseo_video_ed25519
    IdentitiesOnly yes
```

If port 22 is blocked on your network, use a `ProxyCommand` in that entry; the plugin only calls `ssh`. Windows uses the built-in `C:\Windows\System32\OpenSSH\ssh.exe` when present, otherwise `ssh` on `PATH`; override with `tunnel.sshPath`.

On the server, use a tunnel-only account: remote forwarding only, `PermitListen 127.0.0.1:18080`, `PermitOpen none`, no TTY/agent/X11 forwarding and no command execution. Keep the listener private. If Paseo's daemon runs on the HTTPS host itself, omit `tunnel`, set `publicBaseUrl`, and proxy to `127.0.0.1:9780` directly.

Inside the relay's **existing TLS-enabled Nginx server block**, add:

```nginx
location /video/ {
    proxy_pass http://127.0.0.1:18080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_request_buffering off;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
    access_log off;
}
```

Keep your certificate configuration and existing Paseo relay routes intact. Validate with `nginx -t` before reload. Do not publish port 9780 or 18080. The browser must trust the HTTPS certificate; a certificate error is not fixed by increasing buffers or disabling certificate validation.

## 3. Playback and validation

Open an allowed MP4 in Paseo and select **Streaming Video → Play in browser**. The file panel prepares the link automatically. For a local test of a public link, replace its origin with the loopback origin printed in the plugin log, keeping path and fragment. Do not post grants or session cookies in logs or issues.

### Windows notes

- Install ffmpeg with `winget install Gyan.FFmpeg` (or set `ffmpegPath` / `ffprobePath` to the `.exe` files) and fully restart Paseo so the daemon inherits the new `PATH`.
- If Windows Firewall prompts for Paseo, it is not needed: the origin listens on `127.0.0.1` only.
- Behind TLS-inspecting corporate proxies, Node-based Paseo may reject the relay certificate ("unable to get local issuer certificate"). Export the corporate root CA to PEM and set the user environment variable `NODE_EXTRA_CA_CERTS` to it, then restart Paseo. This affects Paseo's relay, not this plugin.

```sh
paseo plugin ls --json
paseo plugin logs streaming-video --json
npm run check
npm test
```

`npm run inspect -- /path/video.mp4` checks codec and MP4 box layout. `scripts/probe-range.mjs` accepts private `VIDEO_URL` / `VIDEO_COOKIE` environment variables for authenticated HTTP checks. `scripts/test-browser.mjs` can test local Chrome with OpenCLI using a private JSON file containing a prepare RPC result; keep that file outside the repository.

## Diagnostics

Diagnostics are **off by default**. Opt in by adding an absolute `diagnosticsPath` to the origin config, then reload the plugin. The origin file is bounded to 10 MiB and receives HTTP outcomes, media metadata, file-stream completion/cancellation and authenticated player samples. Grants, cookies and local source paths are not logged; metadata includes the video basename and browser user agent.

Player telemetry is a small same-origin POST protected by the video's session cookie. It records buffer depth, waiting events and dropped frames every five seconds during playback. `networkEstimateMbps` is the browser's estimated connection downlink, **not measured download throughput**. Nginx's delivered byte count and request duration are needed for transfer analysis; if enabling temporary proxy logs, exclude query strings, cookies and authorization bodies and configure rotation.

Remove `diagnosticsPath` and reload to stop origin diagnostics. Reload invalidates live playback grants and sessions, so reopen videos from Paseo afterwards. Raw production logs stay outside Git.

## Cache and rollback

A full remux cache produces an explicit error. Stop/disable the plugin before removing unused cache files; source videos are not cache files. There is no automatic live-cache eviction.

```sh
paseo plugin disable streaming-video --json
```

Disabling the plugin also stops its tunnel. Remove only the `/video/` proxy configuration you added after validating unrelated changes. To restore a previous plugin, reinstall its source with the Paseo CLI. Reloading a plugin does not require restarting the Paseo daemon.
