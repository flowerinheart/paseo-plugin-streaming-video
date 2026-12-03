export const messages = {
  en: {
    panelTitle: "Streaming Video",
    hint: "Stream in your browser and seek without downloading the whole file.",
    preparing: "Preparing browser playback…",
    retrying: "Retrying…",
    retry: "Retry",
    open: "Play in browser",
    copy: "Copy playback link",
    copied: "Link copied",
    copyFailed: "Could not copy the link",
    openFailed: "Copy the link and open it in your browser.",
    pageTitle: "Paseo Streaming Video",
    checking: "Checking playback link…",
    playing: "Playing",
    paused: "Paused",
    ended: "Playback finished",
    buffering: "Buffering…",
    seeked: "Position updated",
    ready: "Press play. Seek to load the part you need.",
    videoFailed:
      "Video could not load. Reopen the video in Paseo for a fresh link, or check browser codec support.",
    language: "Language",
    allowedRoots: "Configure allowed video directories first.",
    serviceError: "Media service error",
    grantLimit: "Too many active playback links. Try again later.",
    outsideRoots: "Video is outside the allowed directories.",
    mp4Only: "Only MP4 and MP3 files are supported.",
    regularFile: "A regular video file is required.",
    assetLimit: "Too many registered videos. Reload the plugin.",
    unsupportedCodec:
      "Use an H.264 / yuv420p + AAC MP4, or an MP3 audio file.",
    cacheSize:
      "Video exceeds the cache budget. Convert it to faststart MP4 first.",
    cacheFull: "Cache is full. Remove unused cache files and try again.",
    sourceChanged: "Video changed during preparation. Try again.",
    originMismatch: "Origin does not match.",
    requestTooLarge: "Request is too large.",
    invalidRequest: "Invalid request",
    expiredLink:
      "Link expired or was already used. Reopen the video in Paseo for a fresh link.",
    notFound: "Not found",
    expiredSession:
      "Playback authorization expired. Reopen the video in Paseo.",
    diagnosticsRate: "Too many diagnostic requests.",
    changedFile: "File changed or was deleted. Reopen the video in Paseo.",
    connectionLimit: "Too many playback connections. Try again shortly.",
    prepareFailed:
      "Could not prepare this video. Check the file and server configuration.",
    ffmpegMissing:
      "ffmpeg / ffprobe not found on the daemon machine. Install them or set ffmpegPath / ffprobePath.",
    portInUse:
      "The configured media port is already in use. Change port in streaming-video.json.",
    configInvalid: "streaming-video.json is not valid JSON or has an invalid relayMode.",
    gatewayConfig:
      "VPS gateway needs vps.url / vps.host (or a self-hosted Paseo relay) and a Paseo server ID. Showing local/LAN links.",
    gatewayCert:
      "VPS gateway certificate missing. See plugin logs for the key to sign. Showing local/LAN links.",
    vpsConfigMissing:
      "relayMode is set to \"vps\" but no VPS URL/host is configured in ~/.paseo/streaming-video.json. Showing local/LAN links.",
    tunnelDown:
      "VPS tunnel is offline. Showing local/LAN links until it reconnects.",
    quickTunnelConnecting:
      "Quick tunnel is connecting. Use local/LAN or Paseo Relay playback now, or retry in a few seconds.",
    quickTunnelMissing:
      "cloudflared is not installed on the daemon host. Install cloudflared or use LAN / Paseo Relay / VPS mode.",
    quickTunnelDown:
      "Quick tunnel is temporarily offline. Showing local/LAN links until it reconnects.",
    localOnly:
      "Ready on this computer. For remote phones, connect on the same Wi-Fi/Tailscale, enable official.quickTunnel, or configure your own VPS in ~/.paseo/streaming-video.json.",
    openLan: "Play on same Wi-Fi (direct)",
    lanHint: "Direct LAN link: works immediately when phone and computer share Wi-Fi.",
    openTailscale: "Play via Tailscale (direct)",
    playRelay: "Play via Paseo Official Relay",
    loadingRelay: "Loading via Paseo Official Relay…",
    relayTooLarge:
      "File exceeds the Paseo Relay transfer cap. Use same Wi-Fi, Tailscale, quickTunnel, or your own VPS.",
    relayPlayFailed: "Could not stream via Paseo Official Relay. Try again.",
    modeOfficial: "Relay mode: Paseo Official (zero-config)",
    modeVps: "Relay mode: Self-hosted VPS",
  },
  zh: {
    panelTitle: "流式视频",
    hint: "在浏览器流式播放，可拖动进度，无需下载完整文件。",
    preparing: "正在准备浏览器播放…",
    retrying: "正在重试…",
    retry: "重试",
    open: "在浏览器播放",
    copy: "复制播放链接",
    copied: "已复制链接",
    copyFailed: "复制失败",
    openFailed: "请复制链接，用浏览器打开。",
    pageTitle: "Paseo 流式视频",
    checking: "正在验证播放链接…",
    playing: "正在播放",
    paused: "已暂停",
    ended: "播放结束",
    buffering: "正在缓冲…",
    seeked: "进度已更新",
    ready: "点击播放，可拖动进度按需加载。",
    videoFailed:
      "视频加载失败。请从 Paseo 重新打开视频获取新链接，或检查浏览器编码支持。",
    language: "语言",
    allowedRoots: "请配置允许的视频目录。",
    serviceError: "媒体服务错误",
    grantLimit: "播放链接数量已达上限，请稍后重试。",
    outsideRoots: "视频不在允许目录内。",
    mp4Only: "目前仅支持 MP4 和 MP3。",
    regularFile: "需要常规视频文件。",
    assetLimit: "媒体登记数量已达上限，请重新加载插件。",
    unsupportedCodec: "请使用 H.264 / yuv420p + AAC 的 MP4，或 MP3 音频。",
    cacheSize: "视频超过缓存容量，请先转为 faststart MP4。",
    cacheFull: "缓存空间不足，请清理未使用缓存后重试。",
    sourceChanged: "视频准备时发生变化，请重试。",
    originMismatch: "来源不匹配。",
    requestTooLarge: "请求过大。",
    invalidRequest: "无效请求",
    expiredLink: "链接已过期或已使用，请从 Paseo 重新打开视频获取新链接。",
    notFound: "未找到",
    expiredSession: "播放授权失效，请从 Paseo 重新打开视频。",
    diagnosticsRate: "诊断请求过快。",
    changedFile: "文件已改变或删除，请从 Paseo 重新打开视频。",
    connectionLimit: "播放连接过多，请稍后重试。",
    prepareFailed: "无法准备视频，请检查文件和服务器配置。",
    ffmpegMissing:
      "daemon 所在机器上找不到 ffmpeg / ffprobe，请安装或设置 ffmpegPath / ffprobePath。",
    portInUse: "配置的媒体端口已被占用，请修改 streaming-video.json 中的 port。",
    configInvalid: "streaming-video.json 不是有效的 JSON，或 relayMode 无效。",
    gatewayConfig:
      "VPS 网关需要配置 vps.url / vps.host（或自建 Paseo 中继）和服务器 ID，当前提供本机/局域网链接。",
    gatewayCert: "缺少 VPS 网关证书，请在插件日志中查看待签名的公钥。当前提供本机/局域网链接。",
    vpsConfigMissing:
      "relayMode 已设为 \"vps\"，但 ~/.paseo/streaming-video.json 中未填写 VPS 地址或主机。当前提供本机/局域网链接。",
    tunnelDown: "VPS 隧道离线，恢复前暂提供本机/局域网链接。",
    quickTunnelConnecting:
      "Quick Tunnel 正在建立，可先用本机/局域网或 Paseo 官方中继播放，或几秒后重试。",
    quickTunnelMissing:
      "daemon 所在机器未安装 cloudflared。请安装 cloudflared，或改用局域网 / Paseo 官方中继 / 自建 VPS 模式。",
    quickTunnelDown: "Quick Tunnel 暂时离线，恢复前暂提供本机/局域网链接。",
    localOnly:
      "本机已就绪。外网手机播放可同 Wi-Fi / Tailscale 直连、开启 official.quickTunnel，或在 ~/.paseo/streaming-video.json 中配置自己的 VPS。",
    openLan: "同一 Wi-Fi 直连播放",
    lanHint: "局域网直连：手机与电脑在同一 Wi-Fi 下无需任何配置即可秒开。",
    openTailscale: "通过 Tailscale 直连播放",
    playRelay: "通过 Paseo 官方中继播放",
    loadingRelay: "正在通过 Paseo 官方中继加载…",
    relayTooLarge:
      "文件超过 Paseo 官方中继传输上限，请使用同 Wi-Fi、Tailscale、quickTunnel 或自建 VPS 播放。",
    relayPlayFailed: "通过 Paseo 官方中继加载失败，请重试。",
    modeOfficial: "中继模式：Paseo 官方（免配置）",
    modeVps: "中继模式：自建 VPS",
  },
};

export function languageFor(locale = "en") {
  return /^zh(?:[-_,;]|$)/i.test(locale) ? "zh" : "en";
}

export function translate(locale, key) {
  return messages[languageFor(locale)][key] || messages.en.serviceError;
}
