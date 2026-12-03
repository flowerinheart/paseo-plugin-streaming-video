# 视频传输调研

核对日期：2026-10-30。只使用公开论文、字节系产品官方文档和标准文档。TikTok、抖音生产系统并未完整公开；不能把某篇历史测量论文或商业SDK的能力表当作2026年App的全部实现。

## 可以确认的公开事实

| 来源 | 证据性质 | 确认内容 | 对本项目的启发 |
| --- | --- | --- | --- |
| [Dashlet，USENIX NSDI 2023](https://www.usenix.org/conference/nsdi23/presentation/li-zhuqi)，[论文](https://www.usenix.org/system/files/nsdi23-li-zhuqi.pdf) | 第三方对当时TikTok的测量；不是当前官方架构 | 当时观察到按字节大小分块，首块约1MB、余下部分另一块；维护多个视频缓冲、选择码率和预加载顺序 | 快起播依赖先取可播放的数据，避免为用户未观看的内容传输整文件。不能照搬历史1MB策略或声称TikTok今天仍如此 |
| [Multipath Smart Preloading，IEEE Network 2023](https://doi.org/10.1109/MNET.2023.3321526) | 学术论文描述当时抖音PCDN与预加载 | PCDN多路径、分段数据range和预加载大小/优先级/码率选择；涉及大规模流量成本 | 这些设计针对大量用户和滑动feed。本插件没有相同需求，第一版不引入PCDN或复杂预取算法 |
| [抖音短剧插件预加载API](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/industry-plugin/playlet-plugin/preload-resource-video) | 抖音开放平台特定API，不代表整个App | 可指定0～1MB预加载，最多5个任务；该API格式表包含MP4和DASH，不支持HLS预加载 | 小块首屏预取是有价值的思路；不能据这张表推断抖音所有业务不用HLS |
| [火山引擎播放器功能](https://docs.volcengine.com/docs/video-on-demand/player-sdk-feature-details?lang=zh) | 当前字节系商业产品文档 | MP4、HLS、BASH/DASH；预加载、边播边缓存、seek、动态buffer和ABR等能力 | 现代方案不等于只选HLS。应按需求选容器和播放控制复杂度 |
| [BytePlus React Native ABR](https://docs.byteplus.com/en/docs/byteplus-vod/abr-playback-rn) | 当前产品指导 | ABR带宽估计需要时间，中长视频更适合；短视频建议优化初始码率选择 | 本插件以短视频检查为主，单个兼容码率更合适；弱网有证据后再增加ABR |
| [BytePlus Web ABR](https://docs.byteplus.com/en/docs/byteplus-vod/abr_streaming_web) | 当前产品文档 | MP4也可做多码率切换，但需要不同版本关键帧/IDR对齐 | 不自行用多份任意MP4拼装“无缝ABR”；需要时使用标准打包工具和成熟播放器 |

## 标准与播放器依据

- [MDN HTTP Range](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests)：`Accept-Ranges`、`206`、`Content-Range`、`If-Range`、`416`。
- [MDN MSE](https://developer.mozilla.org/en-US/docs/Web/API/Media_Source_Extensions_API)：不需要显式码率/缓冲控制时，原生媒体标签可以满足需求；MSE会增加打包和播放器工作。
- [MDN seek与缓冲](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Audio_and_video_delivery/buffering_seeking_time_ranges)：Range允许访问尚未下载的时间段。
- [FFmpeg MOV/MP4格式](https://ffmpeg.org/ffmpeg-formats.html#mov_002c-mp4_002c-ismv)：`+faststart`通过第二遍处理把`moov`索引移到文件开头；这是重新封装，不会把HEVC变成H.264。

## Paseo 能力与限制

- [现有video-panel说明](https://github.com/ortschun/paseo-video-panel/blob/main/OVERVIEW.md)：整文件读完再播放；Android文档查看器不能显示视频。
- [Android DocumentFrame](https://github.com/getpaseo/paseo/blob/main/packages/app/src/file-panels/document-frame/index.tsx)：只接受`file:`地址，并对Android扩展名做限制。不能直接给它HTTPS视频地址解决问题。
- [Plugin UI SDK](https://github.com/getpaseo/paseo/blob/main/packages/plugin/src/client/ui.ts)：上游声明`ExternalLink`与`copyText`，适合作为浏览器入口。Android实际客户端版本与插件宿主是否提供这两个导出需先验证。
- [Plugin server contracts](https://github.com/getpaseo/paseo/blob/main/packages/plugin/src/server/contracts.ts)：支持注册类型化RPC handler，可用作生成授权播放链接的控制入口。

核对上游主分支提交：`1aef1ec6625f2c32cbd62cfbeb02cffb43a275d2`。正式实现时必须按实际已安装Paseo版本核对API，不直接把主分支当作兼容性保证。

## 已有环境基线

远端 VPS CPU 服务器，2vCPU/2GB规格；本机经过企业HTTPS检查。裸WebSocket v2经过“本机→自建 VPS 中继→本机”六次传输：9,866,466字节MP4，1.84～1.93秒，5.12～5.35MB/s，内容校验通过。这是中继传输基线，不是HTTP Range、插件起播或Android实测。

该样本为22秒、H.264、AAC、1280×704、yuv420p，平均文件码率约3.59Mbps。带宽是否充足还需检查瞬时码率和真实手机网络。

本次运行仓库媒体检查器确认：测试样本`moov`位于偏移32、大小16,686字节，`mdat`位于偏移16,726；不是fragmented MP4。该样本无需先remux即可进入浏览器Range播放验证。这里只确认封装与编码，不等同于手机已播放成功。
