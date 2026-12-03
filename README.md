# Paseo Streaming Video

[简体中文](README.zh-CN.md)

**Instant HTTP `206` Range streaming for `.mp4` videos and `.mp3` audio in [Paseo](https://paseo.sh) — works out of the box with zero setup, and scales to your own VPS when you need high-speed cellular playback.**

---

## Why This Plugin?

Most remote coding-agent video viewers either download the entire file before playback starts (slow and memory-heavy on mobile) or enforce small 30 MB caps / desktop-only limits. **Paseo Streaming Video** is built specifically for real-world media workflows (AI-generated videos, screen recordings, large renders, audio tracks) across desktop and phone:

- **Instant startup & true seeking**: Uses native browser `<video>` / `<audio>` with strict HTTP `206 Partial Content` Range streaming — scrub to any second of a 500 MB MP4 without downloading the whole file.
- **Zero-config on day one**: Install and open any `.mp4` or `.mp3` immediately. No config file, no VPS, and no `ffmpeg` required to start playing.
- **Choose your relay mode (`relayMode`)**:
  - **Paseo Official Relay (`official`)**: Works immediately on the same computer, same Wi-Fi LAN, Tailscale, built-in Paseo E2EE Relay chunked playback, or an optional zero-VPS `cloudflared` HTTPS quick tunnel.
  - **Self-hosted VPS (`vps`)**: Plug in your own VPS URL, host, and SSH port in your private local config file for full-speed HTTPS streaming to phones anywhere.
- **Privacy-first by design**: Every user stores their own VPS URL, port, and allowed directories locally in `~/.paseo/streaming-video.json`. Nothing about your servers or files is ever baked into the plugin.
- **Authenticated per-file sessions**: Every link carries a single-use 192-bit grant exchanged via `POST` for an asset-scoped `HttpOnly; SameSite=Strict` cookie, with `realpath` directory allowlisting and `Referrer-Policy: no-referrer`.

---

## Core Features

| Feature | Details |
| --- | --- |
| **MP4 & MP3 Range Streaming** | True HTTP `206` / `416` / `If-Range` streaming with `Accept-Ranges: bytes` and immediate stream teardown when a viewer closes or seeks. |
| **Dual Relay Modes** | Switch cleanly between `auto` (default), `official` (Paseo Official Relay), and `vps` (Self-hosted VPS) via `~/.paseo/streaming-video.json` or `PASEO_STREAMING_VIDEO_RELAY_MODE`. |
| **Zero-Config Direct Routes** | Automatically binds LAN (`lan: true` by default) and detects both RFC-1918 Wi-Fi IPv4 and Tailscale (`100.64.0.0/10`) addresses. |
| **Official E2EE Relay Fallback** | Built-in `streaming-video.chunk` RPC streams files (up to 128 MB by default) directly over Paseo's official encrypted relay on Web/Desktop with zero ports or tunnels. |
| **Optional Zero-VPS Quick Tunnel** | Set `"official": { "quickTunnel": true }` (with `cloudflared` installed) for instant public HTTPS Range streaming on 4G/5G phones without owning a VPS. |
| **Three Self-Hosted VPS Transports** | Supports multi-host SSH Unix-socket gateway (`/v/<serverId>`), single-host SSH `-R` reverse tunnel (custom user & SSH port), or direct Nginx/Caddy/FRP reverse proxy. |
| **Optional `ffmpeg` Faststart Cache** | When `ffprobe`/`ffmpeg` are present, non-faststart MP4s are losslessly remuxed (`-c copy -movflags +faststart`) into a bounded cache. If `ffmpeg` is absent, files still stream directly. |
| **Bilingual UI (EN / 中文)** | Plugin panel and browser player automatically follow Paseo's language with an in-player language switcher. |

---

## How Routing Works

```mermaid
flowchart LR
  U["Paseo File Panel (.mp4 / .mp3)"] --> P["Plugin Server (127.0.0.1 / LAN)"]
  P -->|"relayMode: official (default)"| O1["Localhost / Same Wi-Fi LAN / Tailscale"]
  P -->|"relayMode: official (Web/Desktop)"| O2["Paseo Official E2EE Relay RPC"]
  P -->|"official.quickTunnel: true"| O3["cloudflared HTTPS Quick Tunnel"]
  P -->|"relayMode: vps"| V["Your VPS (SSH Gateway / SSH Tunnel / Direct Proxy)"]
  O1 --> B["Native Browser Player (HTTP 206 Range)"]
  O3 --> B
  V --> B
```

---

## Quick Start (Zero Configuration)

Install the plugin in Paseo (requires Paseo `>= 0.14.0`, Node `>= 22`):

```bash
paseo plugin install <this-repo-git-url-or-local-path>
```

Open any `.mp4` or `.mp3` in Paseo's file explorer and select the **Streaming Video** panel:

1. **Same computer**: Click **Play in browser**.
2. **Phone / tablet on the same Wi-Fi**: Click **Play on same Wi-Fi (direct)**.
3. **Devices on Tailscale**: Click **Play via Tailscale (direct)**.
4. **Remote Desktop / Web on Paseo's official relay**: Click **Play via Paseo Official Relay**.

No config file is required for any of the above.

---

## Configuration (`~/.paseo/streaming-video.json`)

Each user keeps their own settings in `$PASEO_HOME/streaming-video.json` (default: `~/.paseo/streaming-video.json`). Copy [`streaming-video.example.json`](streaming-video.example.json) as a starting point.

### Mode 1: Paseo Official Relay (`"relayMode": "official"`)

Best when you use Paseo's official relay (`relay.paseo.sh:443`) and do not want to manage a VPS.

- Works out of the box with no file at all (Local + Same Wi-Fi LAN + Tailscale + Official Relay RPC).
- To enable unlimited-size 4G/5G mobile HTTPS playback without a VPS, install `cloudflared` on the host and create `~/.paseo/streaming-video.json`:

```json
{
  "relayMode": "official",
  "official": {
    "quickTunnel": true
  }
}
```

### Mode 2: Self-hosted VPS (`"relayMode": "vps"`)

Best for multi-machine setups and low-latency mobile playback over your own VPS. Put your own VPS URL, host, and port in `~/.paseo/streaming-video.json`:

#### A. Multi-host SSH Gateway (multiple Paseo hosts share one VPS)

Run [`gateway/install.sh`](gateway/install.sh) once on your VPS and sign each machine's device key with [`gateway/sign.mjs`](gateway/sign.mjs) (see [docs/deployment.en.md](docs/deployment.en.md)). Then configure each Paseo host:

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

#### B. Single-host SSH Reverse Tunnel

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

#### C. Direct Reverse Proxy (Nginx / Caddy / FRP already routes to local port)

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

### Mode 3: Auto (`"relayMode": "auto"`, default)

- Automatically uses **VPS mode** if `vps` (or legacy `gateway` / `tunnel` / `publicBaseUrl`) is configured in `~/.paseo/streaming-video.json`.
- Automatically uses **Official Relay mode** otherwise.

### Full Reference

| Key | Default | Description |
| --- | --- | --- |
| `relayMode` | `"auto"` | `"auto"`, `"official"`, or `"vps"`. Can also be overridden by `PASEO_STREAMING_VIDEO_RELAY_MODE`. |
| `lan` | `true` | Bind `0.0.0.0` to expose direct LAN and Tailscale URLs. Set `false` for `127.0.0.1` only. |
| `port` | `9780` | Local HTTP port. When omitted, automatically falls back to any free port if `9780` is occupied. |
| `allowedRoots` | `[os.homedir()]` | Realpath-enforced directory allowlist for media files. |
| `cacheDir` | `$PASEO_HOME/streaming-video-cache` | Directory for optional `ffmpeg` `+faststart` remux cache. |
| `cacheBudget` | `2147483648` (2 GiB) | Max total size of remuxed cache files. |
| `ffmpegPath` / `ffprobePath` | `"ffmpeg"` / `"ffprobe"` | Optional custom paths; if missing, media streams directly without remuxing. |
| `official.quickTunnel` | `false` | Opt-in `cloudflared` quick HTTPS tunnel for cellular mobile streaming without a VPS. |
| `official.cloudflaredPath` | `"cloudflared"` | Path to `cloudflared` binary when `quickTunnel` is enabled. |
| `official.maxRelayBytes` | `134217728` (128 MB) | Max file size allowed over Paseo Official E2EE Relay RPC playback. |
| `vps.url` | — | Public HTTPS base URL of your VPS (e.g. `https://video.example.com`). |
| `vps.host` | derived from `vps.url` | SSH hostname/IP of your VPS. |
| `vps.port` / `vps.sshPort` | `22` | SSH port on your VPS. |
| `vps.user` | `"paseo-gw"` (gateway) | SSH username on your VPS. |
| `vps.transport` | `"gateway"` | `"gateway"`, `"tunnel"`, or `"direct"`. |
| `vps.remotePort` | `18080` | Remote loopback port for `"tunnel"` mode. |
| `vps.proxy` | `null` | Set `"relay"` to tunnel SSH over `wss://<host>/ssh`, or pass a custom `wss://` endpoint. |

---

## Development & Tests

```bash
npm install
npm run check
npm test
```

## License

[MIT](LICENSE)
