# 第一版设计

范围：完成文件的点播；优先Android Chrome和桌面浏览器；Linux本机和现有远端 VPS 服务器。实现和当前部署已完成；实际验证范围见 verification.md。

## 组件与数据路径

```mermaid
flowchart LR
    APP[Paseo 文件面板或聊天] -->|申请链接：仅元数据| PLUGIN[本机插件服务]
    PLUGIN -->|HTTPS 播放链接| APP
    APP -->|用户打开链接| WEB[Android Chrome / 桌面浏览器]
    WEB -->|HTTPS + Range| NGINX[VPS Nginx /video/]
    NGINX -->|回环代理| TUNNEL[独立 SSH 反向隧道]
    TUNNEL -->|回环 HTTP| ORIGIN[本机媒体服务]
    ORIGIN -->|按需流式读取| FILE[原文件 / faststart 缓存副本]
```

Paseo原有`/ws`中继和聊天不变。视频使用独立连接；独立隧道也不与日常管理SSH共用会话。视频不在远端 VPS长期存储。服务器只增加一个Nginx路径，隧道服务端端口只监听回环，不直接公网暴露。

媒体服务嵌入插件服务进程，使用Node原生HTTP、文件流和`stream.pipeline`。插件服务内部注册asset，不提供可被公网调用的“读取任意路径”接口。播放器为静态HTML/少量原生JS，无React、MSE或播放器SDK运行依赖。

## Paseo 入口

文件面板注册MP4扩展名。点击“准备播放”通过类型化插件RPC请求播放链接；RPC只返回状态、显示名和HTTPS链接。Android面板优先使用宿主`ExternalLink`打开浏览器，不调用`DocumentFrame`。先对实际Android安装版本验证导出能力；若不支持，先提供普通聊天链接或复制入口。

第一版所有平台的验收基线都是顶层浏览器页面。暂不把跨站iframe作为主要入口：`app.paseo.sh`与视频服务不同站点，第三方cookie策略会使授权更复杂。Web内嵌播放后续单独处理。

## 媒体登记与准备

- 用户明确选定的视频必须位于配置允许的目录；解析`realpath`后做路径边界校验，而非字符串前缀比较。
- 仅接受常规文件，第一版仅MP4；打开文件后再验证文件身份，防止symlink或路径替换绕过检查。
- 保存文件身份、大小和高精度mtime快照。该asset对应固定字节表示；文件变化则失效，后续请求返回410，不能把新文件的字节拼进旧播放。
- `ffprobe`确认编码、像素格式、时长。H.264/yuv420p且AAC或无音轨是第一版兼容目标，不宣称HEVC通用兼容。
- 已faststart文件直接使用；非faststart仅在本机重新封装缓存副本。一次只运行一个准备任务，输出临时文件成功后原子重命名；不修改原文件，不进行云端实时转码。
- 缓存按文件身份与处理版本复用，初始磁盘上限2GiB，可配置；不能删除正在使用的文件。无DB、无跨用户CDN缓存。

## 接口契约

| 入口 | 调用者 | 行为 |
| --- | --- | --- |
| `streaming-video.prepare` 类型化RPC | 已连接且有权限的Paseo客户端 | 校验文件/根目录、准备asset；返回`preparing`或`ready`及播放链接。不能仅凭客户端传来的workspaceId相信文件权限 |
| `GET /video/watch/<assetId>` | 浏览器 | 返回同源播放器壳；不包含本地路径或视频内容 |
| `POST /video/session` | 播放器页面 | 用assetId和短期grant换取仅该asset的播放cookie；公网接口不接受本地路径 |
| `GET /video/assets/<assetId>` | 浏览器视频标签 | 校验cookie及文件身份；返回200/206视频流 |
| `HEAD /video/assets/<assetId>` | 浏览器/验证工具 | 相同授权与身份检查，返回长度及验证器，不读媒体body |

示例链接：`https://video-host/video/watch/opaque-asset-id#grant=opaque-secret`。grant不放query或路径，浏览器页面读取fragment，通过同源POST兑换后立即从地址栏移除。页面不加载第三方资源，设置`Referrer-Policy: no-referrer`。

grant为随机能力凭据，绑定单个asset，默认5分钟有效、单次兑换。播放session默认1小时绝对有效期，绑定单个asset；服务重启或asset撤销会失效。每个新媒体请求都校验；已经授权并打开的流不因计时器中途截断。到期时页面明确提示重新申请链接。暂停/换网络不绑定IP，不强制以手机IP作为身份。

cookie使用`Secure`、`HttpOnly`、`SameSite=Strict`，Path限制到对应asset资源路径。不同asset可使用同名、不同Path的cookie。顶层页面内的视频请求同源，避免第三方cookie依赖。短期grant保存在URI fragment依然是凭据，应保密；浏览器历史/聊天里的分享链接并非无风险。

公共接口不接受客户端自选源URL或路径，不支持匿名目录浏览。RPC登记授权必须复用实际Paseo/插件可获得的权限边界；如API无法证明workspace归属，第一版以管理员明确配置的允许根目录为硬边界，不对用户声称有更细的权限隔离。

## Range与流式输出

- 无Range：`200`，正确`Content-Type: video/mp4`、`Content-Length`、`Accept-Ranges: bytes`。
- 支持单区间`bytes=start-end`、`bytes=start-`、`bytes=-suffix`；可满足范围返回`206`与准确`Content-Range`。
- 语法正确但无可满足区间返回`416`和`Content-Range: bytes */size`。
- 第一版不实现multipart/byteranges。多区间或非法Range可以按HTTP允许的方式忽略并返回200；不能错误地把多区间当成一个区间。
- 使用每个固定asset唯一的强ETag；`If-Range`匹配时206，不匹配时按完整表示200。修改后的文件使asset失效，而不是继续返回同ETag。
- HEAD无body；媒体无需压缩，避免改变字节偏移；私有媒体响应不进入共享缓存。
- 使用64KiB文件流和Node pipeline背压；浏览器取消/seek/关闭页面立即销毁对应文件流及连接，不读取剩余文件。
- 不用`readFile`、base64、整文件Blob或自制32MiB WebSocket媒体帧。首帧前不等待完整下载；浏览器仍可自行预取或下载剩余内容。
- 初始最多4个并发媒体body响应，适配一到两个观看端；超限明确429和Retry-After，无无限等待队列。首版不自研按块调度。

播放器使用`<video controls playsinline preload="metadata">`。无需自动有声播放；用户点击播放。记录链接打开、授权完成、首次play、首个呈现帧、seek完成和stall事件，明确区分网络下载与解码/页面时间。

## 部署与生命周期

本机服务拟监听`127.0.0.1:9780`，SSH反向端口拟为远端 VPS`127.0.0.1:18080`。这是拟用端口，实施时先检查占用。隧道示意：

```sh
ssh -NT -o ExitOnForwardFailure=yes -o ServerAliveInterval=20 -o ServerAliveCountMax=3 \
  -R 127.0.0.1:18080:127.0.0.1:9780 video-tunnel-host
```

现有办公网络可通过已有HTTPS WebSocket SSH入口建立连接；给媒体隧道配置独立身份/连接。最终采用专用密钥，限制反向监听端口和会话权限。以用户systemd服务管理隧道，重启和断线自动恢复，不改动系统全局TLS信任或关闭证书校验。

Nginx仅代理`/video/`到回环端口，保留Range、If-Range、Cookie和响应长度；关闭媒体代理缓冲/临时落盘，取消请求传递到源端。访问日志不记录授权body、cookie或grant，生产不输出本地文件路径。正常保留现有Paseo `/ws`、管理 `/ssh`、证书续期与原配置备份。

HTTP/2可在现有HTTPS入口启用；第一版不要求HTTP/3、QUIC或CDN。SSH+WebSocket隧道有封装成本且TCP存在队头阻塞，必须用相同样本测实际HTTP吞吐，不能把裸中继的41～43Mbps当成新通道已达标。

插件卸载关闭HTTP服务、撤销session；隧道上游不可用时返回明确服务离线。已有中继不随插件停止。Linux外平台、原生Android内嵌视频、直播和多用户媒体管理不属于第一版范围。
