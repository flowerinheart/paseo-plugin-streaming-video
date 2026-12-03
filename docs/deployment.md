# 部署和回滚

插件在 **daemon 所在机器**上运行媒体源站，只监听回环地址。远程浏览器需要一个可访问、证书受信任的 **HTTPS** `/video/` 入口；单纯安装插件不会自动提供公网入口。

## 1. 配置

所有配置项均可省略。没有 `$PASEO_HOME/streaming-video.json`（默认 `~/.paseo/streaming-video.json`）时，插件允许 daemon 本机浏览器播放用户主目录下的 MP4。

| 配置项 | 默认值 | 含义 |
| --- | --- | --- |
| `allowedRoots` | `[用户主目录]` | 允许准备播放的目录；不存在的目录会被跳过。 |
| `port` | `9780`，被占用时自动换空闲端口 | 回环媒体端口；显式配置的端口不会自动改变。 |
| `publicBaseUrl` | 配置 `tunnel` 时由 Paseo 中继推导 | 远程浏览器打开的 HTTPS 源站（不含路径）；`"relay"` 表示强制使用中继地址。 |
| `localBaseUrl` | `http://127.0.0.1:<port>` | 回环源站；没有公网源站时链接使用它。 |
| `tunnel` | 关闭 | `{ "host": "<ssh 主机>", "remotePort": 18080, "sshPath": "...", "args": [] }` |
| `cacheDir` | `$PASEO_HOME/streaming-video-cache` | faststart 转封装私有缓存。 |
| `cacheBudget` | `2147483648` | 缓存上限（字节）。 |
| `ffmpegPath` / `ffprobePath` | `PATH` 中的 `ffmpeg` / `ffprobe`（或 `FFMPEG_PATH` / `FFPROBE_PATH`） | 显式指定工具路径。 |

Windows 路径需按 JSON 转义，例如 `"C:\\Users\\me\\Videos"`。

**公网地址推导。** 配置了 `tunnel`（或 `publicBaseUrl: "relay"`）时，链接使用 Paseo 中已配置的中继，优先级与 Paseo 一致：`PASEO_RELAY_PUBLIC_ENDPOINT` / `daemon.relay.publicEndpoint`，其次 `PASEO_RELAY_ENDPOINT` / `daemon.relay.endpoint`；TLS 取 `publicUseTls` / `useTls` 及对应环境变量。每次生成链接都会重新读取，在 Paseo 中修改中继后无需重载插件。中继被禁用或使用官方 `relay.paseo.sh`（无法承载插件视频）时回退到回环链接，此时请显式设置 `publicBaseUrl`。

公网 HTTPS 会话的 Cookie 带 Secure，本机 HTTP 会话不带；两个入口都不开放 CORS。没有公网任意路径登记接口，必须由已连接的 Paseo 通过插件 RPC 在 `allowedRoots` 内选择文件。

```sh
paseo plugin install /absolute/path/to/paseo-streaming-video --json
```

## 2. 把 HTTPS 转发到源站

### 推荐：共享网关（VPS 只配置一次）

在自建中继 VPS 上以 root 执行一次：

```sh
ssh-keygen -t ed25519 -f paseo_gw_ca -C paseo-gateway-ca   # 在自己电脑上生成，私钥留在本地
sudo sh gateway/install.sh paseo_gw_ca.pub                 # 在 VPS 上执行
```

脚本会做这些事：
- 创建 `paseo-gw` 用户：只能转发 Unix socket，没有 shell，也不能监听 TCP 端口；
- 信任 CA 签发的证书；
- 把 `https://<中继>/v/<serverId>/` 转发到 `/run/paseo-gw/<serverId>.sock`；
- 开启 HTTP/2 和按 IP 的连接数限制，访问日志写到 `/var/log/nginx/paseo-gw.jsonl`。

之后新增电脑无需改动 VPS。在 `streaming-video.json` 中写 `{"gateway": {}}`；如果 22 端口不通，写 `{"gateway": {"proxy": "relay"}}`，SSH 会改走 `wss://<中继>/ssh`。然后：

1. 重载插件，`paseo plugin logs streaming-video` 会打印设备公钥。
2. 在保存 CA 的电脑上签名：`node gateway/sign.mjs paseo_gw_ca "<日志中的公钥>" > gateway_ed25519-cert.pub`。它封装了 `ssh-keygen -s`：密钥 ID 为 serverId，principal 为 `paseo-gw`，有效期 365 天，只授予端口转发权限。
3. 把证书保存为 `$PASEO_HOME/streaming-video/gateway_ed25519-cert.pub`，再重载插件。

域名和路径由 Paseo 中继设置和 `$PASEO_HOME/server-id` 自动得出。隧道离线时，面板会显示提示并给出本机链接。设置 `"lan": true` 会额外提供同一网络直连链接；它监听所有网卡，只建议在可信网络中放行防火墙。

### 单机 SSH 隧道

daemon 和 HTTPS 主机不在同一台机器时，插件启用期间会**自己**维持反向隧道：执行 `ssh -NT -o BatchMode=yes -R 127.0.0.1:<remotePort>:127.0.0.1:<port> <host>`，断开后按 5 秒至 60 秒退避重连。不需要 systemd、launchd 或 Windows 计划任务；隧道状态见 `paseo plugin logs streaming-video`。

`BatchMode` 要求 SSH 可无交互登录：使用无口令提示的密钥（或 ssh-agent），并已接受主机指纹。在 SSH 配置（`~/.ssh/config`；Windows 为 `%USERPROFILE%\.ssh\config`）中添加主机，并手动执行一次 `ssh paseo-video-tunnel true` 接受指纹：

```sshconfig
Host paseo-video-tunnel
    HostName relay.example.com
    User paseo-video
    IdentityFile ~/.ssh/paseo_video_ed25519
    IdentitiesOnly yes
```

网络封锁 22 端口时，可在该条目中使用 `ProxyCommand`；插件只调用 `ssh`。Windows 优先使用系统自带的 `C:\Windows\System32\OpenSSH\ssh.exe`，否则使用 `PATH` 中的 `ssh`，也可用 `tunnel.sshPath` 指定。

服务器端使用仅用于隧道的账号：只允许远程转发，`PermitListen 127.0.0.1:18080`，`PermitOpen none`，禁用 TTY、agent/X11 转发和命令执行，监听端口不对公网开放。若 Paseo daemon 本身就运行在 HTTPS 主机上，则省略 `tunnel`，设置 `publicBaseUrl`，直接转发到 `127.0.0.1:9780`。

在中继**已有的 TLS Nginx server 块**中加入：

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

保留原有证书配置和 Paseo 中继路由；`nginx -t` 通过后再 reload。不要对公网开放 9780 或 18080。浏览器必须信任该 HTTPS 证书，证书错误无法通过插件或调大缓冲解决。

## 3. 播放与排查

在 Paseo 打开允许目录中的 MP4，选择 **流式视频 → 在浏览器播放**。

```sh
paseo plugin ls --json
paseo plugin logs streaming-video --json
```

### Windows 说明

- 使用 `winget install Gyan.FFmpeg` 安装 ffmpeg（或把 `ffmpegPath` / `ffprobePath` 指向 `.exe`），然后完全退出并重启 Paseo，让 daemon 读到新的 `PATH`。
- Windows 防火墙询问 Paseo 时无需放行：源站只监听 `127.0.0.1`。
- 在会解密 TLS 的公司代理下，基于 Node 的 Paseo 可能拒绝中继证书（"unable to get local issuer certificate"）。把公司根证书导出为 PEM，设置用户环境变量 `NODE_EXTRA_CA_CERTS` 指向它，再重启 Paseo。这影响的是 Paseo 中继本身，不是本插件。

缓存满时先停用插件、删除不再需要的缓存再启用；原视频不会被缓存清理删除。不要在播放中删除缓存。

## 回滚

```sh
paseo plugin disable streaming-video --json
```

停用插件会同时停止其隧道。恢复 Nginx 时先核对其它变更，只移除自己加入的 `/video/` 段，执行 `nginx -t` 后 reload。无需重启 Paseo daemon。
