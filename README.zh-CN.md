# Paseo 流式视频插件（Paseo Streaming Video）

[English](README.md)

**面向 [Paseo](https://paseo.sh) 的大体积 `.mp4` / `.mp3` 流式播放插件：新用户零配置装完即用，支持 HTTP `206` Range 秒开拖放，并可在 Paseo 官方中继与自建 VPS 模式间自由切换。**

---

## 主要卖点（为什么用这个插件？）

很多远程开发工具的视频预览要么必须把整文件下载完才起播（手机端卡顿、吃内存），要么限制 30 MB 上限或仅支持桌面端。**Paseo Streaming Video** 专为 AI 生成视频、大体积录屏、音频产物等高频远程预览场景打造：

- **秒开起播 + 任意拖动进度条**：调用浏览器原生 `<video>` / `<audio>`，严格实现 HTTP `206 Partial Content` 分段流式传输——几百 MB 的 MP4 无需等下载完，点开即播、拖动按需加载。
- **新用户零配置立即可用**：装完插件即可直接播放，**无需写配置文件、无需买 VPS、甚至机器上没装 `ffmpeg` 也能直接流式播放**。
- **双中继模式按需切换（`relayMode`）**：
  - **Paseo 官方中继模式（`official`，默认免配置）**：直接提供本机播放、**同 Wi-Fi 局域网直连**、**Tailscale 直连**、**Paseo 官方 E2EE 中继分块播放**，还支持一键开启免账号 `cloudflared` HTTPS 快捷隧道。
  - **自建 VPS 模式（`vps`）**：每位用户在自己的本地配置文件填写自己的 VPS 域名/IP 与端口，让外网 4G/5G 手机也能高速满速流式预览。
- **隐私安全、零个人信息硬编码**：插件仓库不包含任何个人服务器地址、端口或凭据；运行期仅读取每个用户自己的 `~/.paseo/streaming-video.json`。
- **单文件隔离鉴权**：每次播放签发一次性 192-bit Grant，通过 `POST` 兑换为按资源隔离的 `HttpOnly; SameSite=Strict` Cookie，配合 `realpath` 目录白名单与 `Referrer-Policy: no-referrer`。

---

## 核心功能一览

| 功能 | 说明 |
| --- | --- |
| **MP4 / MP3 原生 Range 流式播放** | 完整支持 `HEAD`、`206`、`416`、`If-Range` 与连接中断立即释放文件句柄，大文件不占内存。 |
| **双中继模式切换** | 支持 `auto`（默认）、`official`（Paseo 官方中继）、`vps`（自建 VPS），可通过 `~/.paseo/streaming-video.json` 或环境变量 `PASEO_STREAMING_VIDEO_RELAY_MODE` 切换。 |
| **零配置多直连通道** | 默认开启 `lan: true`，自动识别局域网私有 IPv4（同 Wi-Fi 手机直连）与 Tailscale 网段（`100.64.0.0/10`）。 |
| **Paseo 官方中继内置兜底** | 内置 `streaming-video.chunk` RPC，在无 VPS、无局域网时也能直接走 Paseo 官方 E2EE 中继播放（桌面/Web 端，默认上限 128 MB）。 |
| **可选免 VPS 快捷隧道** | 在官方模式下设置 `"official": { "quickTunnel": true }`（本机安装 `cloudflared`）即可为外网手机生成临时 HTTPS Range 流媒体地址。 |
| **三种自建 VPS 转发形态** | 支持多机共享 SSH Unix Socket 网关（`/v/<serverId>`）、单机 SSH `-R` 反向隧道（支持自定义 SSH 端口与用户）、以及已有 Nginx/Caddy/FRP 直连反代。 |
| **可选 `ffmpeg` Faststart 缓存** | 本机装有 `ffprobe`/`ffmpeg` 时，自动将非 `faststart` MP4 无损重封装（`-c copy -movflags +faststart`）进受限缓存提升起播速度；未安装时自动降级直接流式传输原文件。 |
| **中英双语界面** | 跟随 Paseo 客户端语言自动切换英文/简体中文，浏览器播放器内置语言切换。 |

---

## 路由架构

```mermaid
flowchart LR
  U["Paseo 文件面板 (.mp4 / .mp3)"] --> P["插件本地媒体服务 (127.0.0.1 / LAN)"]
  P -->|"relayMode: official（默认）"| O1["本机 / 同 Wi-Fi 局域网 / Tailscale 直连"]
  P -->|"relayMode: official（桌面/Web）"| O2["Paseo 官方 E2EE 中继分块播放"]
  P -->|"official.quickTunnel: true"| O3["cloudflared 临时 HTTPS 隧道"]
  P -->|"relayMode: vps"| V["用户自建 VPS（SSH 网关 / SSH 隧道 / 反代直连）"]
  O1 --> B["浏览器原生播放器 (HTTP 206 Range)"]
  O3 --> B
  V --> B
```

---

## 快速开始（新用户零配置）

在 Paseo 中安装插件（要求 Paseo `>= 0.14.0`、Node `>= 22`）：

```bash
paseo plugin install <本仓库 Git 地址或本地路径>
```

在 Paseo 文件树中点开任意 `.mp4` 或 `.mp3`，切换到 **流式视频** 面板即可使用：

1. **同一台电脑**：点击「在浏览器播放」。
2. **手机/平板在同一 Wi-Fi**：直接点击「同一 Wi-Fi 直连播放」。
3. **设备已接入 Tailscale**：点击「通过 Tailscale 直连播放」。
4. **不在同一局域网（桌面/Web + Paseo 官方中继）**：点击「通过 Paseo 官方中继播放」。

以上全部无需新建任何配置文件。

---

## 配置方法（`~/.paseo/streaming-video.json`）

每位用户在自己机器的 `$PASEO_HOME/streaming-video.json`（默认 `~/.paseo/streaming-video.json`）中配置个人参数，完整模板见 [`streaming-video.example.json`](streaming-video.example.json)。

### 模式一：Paseo 官方中继模式（`"relayMode": "official"`）

适合使用 `relay.paseo.sh:443`、不想维护 VPS 的用户。

- **默认免配置即可用**（本机 + 同 Wi-Fi + Tailscale + 官方 E2EE 中继分块播放）。
- 如果需要在手机 4G/5G 外网不限大小流畅播放且不买 VPS，可在主机安装 `cloudflared` 后写入：

```json
{
  "relayMode": "official",
  "official": {
    "quickTunnel": true
  }
}
```

### 模式二：自建 VPS 模式（`"relayMode": "vps"`）

适合多台主机协同、需要手机外网稳定高速流式播放的用户。在每台主机自己的 `~/.paseo/streaming-video.json` 中填写自己的 VPS URL 和端口：

#### 方式 A：多机共享 SSH 网关（多台 Paseo 主机共用一台 VPS，推荐）

在自己的 VPS 上运行一次 [`gateway/install.sh`](gateway/install.sh)，并用 [`gateway/sign.mjs`](gateway/sign.mjs) 给各台主机签发设备证书（详见 [docs/deployment.md](docs/deployment.md)），然后在主机配置：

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

#### 方式 B：单机 SSH 反向隧道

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

#### 方式 C：反代直连（已有 Nginx / Caddy / FRP 将公网域名转发到本机端口）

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

### 模式三：自动判断（`"relayMode": "auto"`，默认）

- 若 `~/.paseo/streaming-video.json` 中配置了 `vps`（或兼容旧版 `gateway` / `tunnel` / `publicBaseUrl`），自动走 **自建 VPS 模式**；
- 否则自动走 **Paseo 官方中继模式**。

### 完整配置项说明

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `relayMode` | `"auto"` | `"auto"` / `"official"` / `"vps"`，也可通过 `PASEO_STREAMING_VIDEO_RELAY_MODE` 覆盖。 |
| `lan` | `true` | 默认监听 `0.0.0.0` 并提供同 Wi-Fi / Tailscale 直连链接；设为 `false` 仅监听 `127.0.0.1`。 |
| `port` | `9780` | 本地媒体服务端口；未指定且 `9780` 被占用时自动换空闲端口。 |
| `allowedRoots` | `[os.homedir()]` | 允许读取媒体文件的目录白名单（基于 `realpath` 校验）。 |
| `cacheDir` | `$PASEO_HOME/streaming-video-cache` | 可选 `ffmpeg` `+faststart` 重封装缓存目录。 |
| `cacheBudget` | `2147483648` (2 GiB) | 重封装缓存空间上限。 |
| `ffmpegPath` / `ffprobePath` | `"ffmpeg"` / `"ffprobe"` | 可选自定义路径；机器未安装时仍可直接流式播放原文件。 |
| `official.quickTunnel` | `false` | 可选开启 `cloudflared` 临时 HTTPS 隧道（零 VPS 支持手机外网大视频）。 |
| `official.cloudflaredPath` | `"cloudflared"` | `cloudflared` 可执行文件路径。 |
| `official.maxRelayBytes` | `134217728` (128 MB) | Paseo 官方中继 RPC 分块播放的单文件大小上限。 |
| `vps.url` | — | 自建 VPS 的公网 HTTPS 基础地址（如 `https://video.example.com`）。 |
| `vps.host` | 自动从 `vps.url` 提取 | VPS 的 SSH 主机名或 IP。 |
| `vps.port` / `vps.sshPort` | `22` | VPS 的 SSH 端口。 |
| `vps.user` | `"paseo-gw"`（gateway 模式） | VPS 的 SSH 登录用户名。 |
| `vps.transport` | `"gateway"` | 转发形态：`"gateway"` / `"tunnel"` / `"direct"`。 |
| `vps.remotePort` | `18080` | `"tunnel"` 模式在 VPS 端监听的回环端口。 |
| `vps.proxy` | `null` | 设为 `"relay"` 可通过 `wss://<host>/ssh` 承载 SSH（穿透限制 22 端口的办公网），或填自定义 `wss://` 地址。 |

---

## 开发与验证

```bash
npm install
npm run check
npm test
```

## 开源协议

[MIT](LICENSE)
