# 2026-10-30 本机验证

已安装 `streaming-video`，状态 running / enabled。`video-panel` 已从插件配置移除，不再加载；原源码留作回滚。Paseo daemon 保持原 PID，未重启。VPS 隧道用户服务 active / enabled，既有中继和 SSH 保持可达。

## 自动化

`npm run check`：TypeScript、Node 语法、播放器静态资源生成通过。

`npm test`：3 个测试通过，覆盖单区间/后缀/开放区间/416、精确字节/HEAD/If-Range、未授权/单次兑换/过期 grant、目录与 symlink 逃逸拒绝、源文件变更410、非faststart缓存副本及复用、429并发上限、64MiB传输取消后关闭文件流且未读完整文件。

通过已安装插件的真实 RPC 生成链接，公网 HTTPS 测试未授权403、Secure cookie、Range206字节与本地原视频完全一致、416。

## 本机 Chrome 实播

样本：147,977,166 bytes，330.224284秒，H.264/AAC，faststart；由已有22秒素材重复封装生成，仅在本地测试目录保存。

| 项目 | 本次单次结果 |
| --- | --- |
| 点击播放至呈现首帧，静音自动化 | 60.5 ms |
| 首帧时缓冲区 | 0–4.679秒，远小于330秒全片 |
| 跳到300秒至呈现画面 | 170.8 ms |
| seeked事件时间 | 111.9 ms |
| 本次浏览器错误/等待事件 | 无 / 0 |

这证明首帧没有等待148MB完整下载，且能seek未缓冲区间。测试是本机HTTP，不是手机公网首帧；不代表P95、多次冷缓存、10分钟连续播放或弱网验收通过。播放器截图和原始JSON在 `reports/`，不提交素材或凭据。

## VPS HTTPS 传输

同一9,866,466-byte真实MP4，经本机→独立SSH/HTTPS WebSocket隧道→VPS Nginx→本机HTTPS客户端，流式计数且校验长度：

| 次数 | 完整传输时间 | 吞吐量，十进制MB/s |
| --- | --- | --- |
| 1 | 1.015秒 | 9.72 |
| 2 | 0.861秒 | 11.46 |
| 3 | 0.865秒 | 11.41 |

约77.8–91.7Mbps。HTTPS请求使用本机已有企业CA验证，未关闭TLS校验。办公网Chrome访问公网IP遇到Privacy error，因此桌面实播与HTTPS传输分别验证。

## 尚未验证

Android真实客户端 ExternalLink/复制入口、Android Chrome实际HTTPS播放、20次P95、弱网、双观看端内存、对聊天延迟影响。不能把本机61ms当作Android首帧承诺。新插件不修改APK，也不提供Android原生内嵌播放。
