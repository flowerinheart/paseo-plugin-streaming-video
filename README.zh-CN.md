# Paseo 流式视频插件（Paseo Streaming Video）

[English](README.md)

在 Paseo 中以 HTTP `206` Range 流式播放大体积 `.mp4` 视频和 `.mp3` 音频，支持拖放进度条秒开，**新用户装完即用**，并支持在 **Paseo 官方中继模式** 与 **自建 VPS 模式** 之间自由切换。

## 核心特性

- **零配置开箱即用**：安装后无需新建任何配置文件、无需自备 VPS、甚至机器上没装 `ffmpeg` 也能直接播放 `.mp4` 和 `.mp3`。
- **双中继模式（`relayMode`）**：
  - **Paseo 官方中继模式（`official`，无 VPS 时的默认模式）**：自动提供本机播放、**同 Wi-Fi 局域网直连**（默认开启 `lan: true`）、**Tailscale 直连**、**Paseo 官方 E2EE 中继分块播放**，以及可选的零 VPS `cloudflared` HTTPS 快捷隧道。
  - **自建 VPS 模式（`vps`）**：从每个用户自己的 `~/.paseo/streaming-video.json` 读取 VPS 地址、端口、SSH 用户和转发方式，仓库代码不包含任何个人服务器信息。支持多机 SSH Unix Socket 网关（`/v/<serverId>`）、单机 SSH `-R` 反向隧道、或直连反代三种方式。
- **默认安全鉴权**：每次播放生成一次性 192-bit Grant 并在浏览器兑换成按文件隔离的 `HttpOnly; SameSite=Strict` Cookie；访问路径严格限制在 `allowedRoots` 白名单内（默认当前用户主目录）。
- **可选 `ffmpeg`/`ffprobe` 加速**：机器已安装时，自动校验编码并将非 `faststart` MP4 无损重封装到受限缓存；未安装时自动降级直接流式传输原文件，不报错。

---

## 快速开始（新用户零配置）

直接安装插件即可使用：

```bash
paseo plugin install /path/to/paseo-streaming-video
# 或从你的 Git 仓库安装：
# paseo plugin install git:<owner>/<repo>
```

在 Paseo 中点开任意 `.mp4` / `.mp3` 文件，切到 **流式视频** 面板即可：
- **同机观看**：点「在浏览器播放」。
- **手机同一 Wi-Fi**：直接点「同一 Wi-Fi 直连播放」（无需任何配置）。
- **已连 Tailscale**：直接点「通过 Tailscale 直连播放」。
- **使用 Paseo 官方中继且不在同一局域网（桌面/Web）**：点「通过 Paseo 官方中继播放」。

---

## 用户独立配置（`~/.paseo/streaming-video.json`）

每位用户在自己机器的 `$PASEO_HOME/streaming-video.json`（默认 `~/.paseo/streaming-video.json`）中填写自己的配置，示例见 [`streaming-video.example.json`](streaming-video.example.json)。

### 模式一：Paseo 官方中继模式（`"relayMode": "official"`）

适合使用 `relay.paseo.sh:443`、没有自建 VPS 的用户。

- **默认即可用**：本机 + 局域网直连 + Tailscale 直连 + Paseo 官方中继分块播放（默认上限 128 MB）。
- **可选：手机 4G/5G 外网无 VPS 流畅播大视频**：在 daemon 所在机器安装 `cloudflared`，然后写入：

```json
{
  "relayMode": "official",
  "official": {
    "quickTunnel": true
  }
}
```

### 模式二：自建 VPS 模式（`"relayMode": "vps"`）

在每个用户自己的 `~/.paseo/streaming-video.json` 中填写自己的 VPS URL、主机和端口：

#### 方式 A：多机共享 SSH 网关（推荐，多台 Paseo 主机共用一台 VPS）

在自己的 VPS 上执行一次 `gateway/install.sh`（详见 [docs/deployment.md](docs/deployment.md)），然后在每台主机配置：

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

#### 方式 C：已有反代直连（Nginx / Caddy / FRP 已把公网地址转发到本机端口）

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

### 模式三：自动选择（`"relayMode": "auto"`，默认）

- 如果 `~/.paseo/streaming-video.json` 里配置了 `vps`（或兼容旧版的 `gateway` / `tunnel` / `publicBaseUrl`），自动启用 **自建 VPS 模式**；
- 否则自动启用 **Paseo 官方中继模式**，零配置立即可用。

### 常用配置项

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `relayMode` | `"auto"` | `"auto"` / `"official"` / `"vps"`（也可用环境变量 `PASEO_STREAMING_VIDEO_RELAY_MODE` 覆盖）。 |
| `lan` | `true` | 默认监听 `0.0.0.0` 提供同 Wi-Fi / Tailscale 直连；设为 `false` 则仅监听 `127.0.0.1`。 |
| `port` | `9780` | 本地媒体端口；未显式指定且 `9780` 被占用时自动切换到空闲端口。 |
| `allowedRoots` | `[os.homedir()]` | 允许流式读取视频/音频的目录白名单。 |
| `official.quickTunnel` | `false` | 可选开启 `cloudflared` 临时 HTTPS 隧道，供无 VPS 的外网手机流畅播放大视频。 |
| `official.maxRelayBytes` | `134217728` (128 MB) | 通过 Paseo 官方 E2EE 中继 RPC 传输的单文件上限。 |

---

## 开发与测试

```bash
npm install
npm run check
npm test
```

## 开源协议

MIT
