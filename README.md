# Paseo Streaming Video

[简体中文](README.zh-CN.md)

Stream large `.mp4` videos and `.mp3` audio from any Paseo host with instant HTTP `206` Range seeking, zero mandatory setup, and selectable **Paseo Official Relay** or **Self-hosted VPS** transport.

## Highlights

- **Zero-config out of the box**: Install the plugin and open any `.mp4` or `.mp3` in Paseo — no config file, no VPS, and no `ffmpeg` required to start playing.
- **Two relay modes (`relayMode`)**:
  - **Paseo Official Relay (`official` / default `auto`)**: Works immediately on localhost, same Wi-Fi LAN (`lan: true` by default), Tailscale (`100.64.0.0/10`), built-in **Paseo E2EE Relay chunked playback** (`streaming-video.chunk`), and optional zero-VPS `cloudflared` HTTPS quick tunnel.
  - **Self-hosted VPS (`vps`)**: Reads each user's own VPS URL, host, SSH port, and transport settings from `~/.paseo/streaming-video.json` (never hardcoded in the plugin). Supports multi-host SSH Unix-socket gateway (`/v/<serverId>`), single-host SSH `-R` tunnel, or direct reverse proxy.
- **Authenticated & safe by default**: Every playback link uses a single-use 192-bit grant exchanged for a per-asset `HttpOnly; SameSite=Strict` cookie; files are restricted to `allowedRoots` (defaults to the daemon user's home directory).
- **Optional `ffmpeg`/`ffprobe` acceleration**: When `ffprobe`/`ffmpeg` are installed, non-faststart MP4s are remuxed (`-c copy -movflags +faststart`) into a bounded local cache for faster seeking. If they are not installed, files still stream directly.

---

## Quick Start (Zero Config)

Install directly from a local folder or Git repository:

```bash
paseo plugin install /path/to/paseo-streaming-video
# or from your own Git URL:
# paseo plugin install git:<owner>/<repo>
```

Open any `.mp4` or `.mp3` file in Paseo and switch to the **Streaming Video** panel:
- On the same machine: click **Play in browser**.
- On a phone/tablet on the same Wi-Fi: click **Play on same Wi-Fi (direct)**.
- On Tailscale: click **Play via Tailscale (direct)**.
- On Desktop/Web over Paseo's official relay without LAN: click **Play via Paseo Official Relay**.

No `~/.paseo/streaming-video.json` is needed for any of the above.

---

## Per-User Configuration (`~/.paseo/streaming-video.json`)

Every user keeps their own settings in `$PASEO_HOME/streaming-video.json` (default: `~/.paseo/streaming-video.json`). See [`streaming-video.example.json`](streaming-video.example.json).

### Mode 1: Paseo Official Relay (`"relayMode": "official"`)

Use this when your Paseo daemon uses `relay.paseo.sh:443` and you do not run your own VPS.

- **Default (zero config)**: Localhost + same-Wi-Fi LAN + Tailscale direct links + Paseo E2EE Relay playback (up to 128 MB by default).
- **Optional 4G/5G phone HTTPS streaming (no VPS required)**: Install `cloudflared` on the daemon host and add:

```json
{
  "relayMode": "official",
  "official": {
    "quickTunnel": true
  }
}
```

### Mode 2: Self-hosted VPS (`"relayMode": "vps"`)

Configure your own VPS URL and port in `~/.paseo/streaming-video.json`. Nothing about your server is stored in the plugin repository.

#### Option A: Multi-host SSH Gateway (recommended for multiple Paseo machines)

Run `gateway/install.sh` once on your VPS (see [docs/deployment.en.md](docs/deployment.en.md)), then put this in each machine's `~/.paseo/streaming-video.json`:

```json
{
  "relayMode": "vps",
  "vps": {
    "url": "https://video.example.com",
    "host": "video.example.com",
    "port": 22,
    "user": "paseo-gw",
    "transport": "gateway",
    "proxy": "relay"
  }
}
```

#### Option B: Single-host SSH Reverse Tunnel

```json
{
  "relayMode": "vps",
  "vps": {
    "url": "https://video.example.com",
    "host": "video.example.com",
    "user": "deploy",
    "port": 22,
    "transport": "tunnel",
    "remotePort": 18080,
    "publicPath": ""
  }
}
```

#### Option C: Direct Reverse Proxy (Nginx / Caddy / FRP already forwards to local port)

```json
{
  "relayMode": "vps",
  "port": 9780,
  "vps": {
    "url": "https://video.example.com",
    "transport": "direct"
  }
}
```

### Mode 3: Automatic (`"relayMode": "auto"`, default)

- If `vps` (or legacy `gateway` / `tunnel` / `publicBaseUrl`) is present in `~/.paseo/streaming-video.json`, the plugin runs in **VPS mode**.
- Otherwise, it runs in **Paseo Official mode** automatically.

### Common Options

| Field | Default | Description |
| --- | --- | --- |
| `relayMode` | `"auto"` | `"auto"`, `"official"`, or `"vps"` (also overridable via `PASEO_STREAMING_VIDEO_RELAY_MODE`). |
| `lan` | `true` | Bind `0.0.0.0` and expose direct LAN / Tailscale URLs. Set `false` for loopback-only (`127.0.0.1`). |
| `port` | `9780` | Local media port. When omitted, falls back to any free port if `9780` is busy. |
| `allowedRoots` | `[os.homedir()]` | Directories allowed to stream media files. |
| `official.quickTunnel` | `false` | Opt-in `cloudflared` quick HTTPS tunnel for cellular mobile streaming without a VPS. |
| `official.maxRelayBytes` | `134217728` (128 MB) | Max file size for chunked playback over Paseo's official E2EE relay RPC. |

---

## Development & Verification

```bash
npm install
npm run check
npm test
```

## License

MIT
