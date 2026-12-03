// Translation resources are embedded by scripts/embed-player.mjs.
const languageSelect = document.getElementById("language");
let language = languageFor(navigator.language || "en");
try {
  language = languageFor(
    localStorage.getItem("paseo-video-language") || navigator.language,
  );
} catch {}
let statusKey = "checking",
  fileName = null;
function renderLanguage() {
  document.documentElement.lang = language;
  document.title = translate(language, "pageTitle");
  document.getElementById("name").textContent =
    fileName || translate(language, "pageTitle");
  document.getElementById("language-label").textContent = translate(
    language,
    "language",
  );
  languageSelect.setAttribute("aria-label", translate(language, "language"));
  languageSelect.value = language;
  document.getElementById("status").textContent = translate(
    language,
    statusKey,
  );
}
function setStatus(key) {
  statusKey = key;
  renderLanguage();
}
languageSelect.addEventListener("change", () => {
  language = languageFor(languageSelect.value);
  try {
    localStorage.setItem("paseo-video-language", language);
  } catch {}
  renderLanguage();
});
renderLanguage();
const video = document.getElementById("video"),
  status = document.getElementById("status");
window.playbackMetrics = { opened: performance.now(), stalls: 0, seeks: [] };
const metrics = window.playbackMetrics;
video.addEventListener("playing", () => {
  setStatus("playing");
  if (!metrics.firstFrame && video.requestVideoFrameCallback)
    video.requestVideoFrameCallback(() => {
      metrics.firstFrame = performance.now();
    });
});
video.addEventListener("pause", () =>
  setStatus(video.ended ? "ended" : "paused"),
);
video.addEventListener("ended", () => setStatus("ended"));
video.addEventListener("play", () => {
  metrics.firstPlay ??= performance.now();
});
video.addEventListener("waiting", () => {
  metrics.stalls++;
  setStatus("buffering");
});
video.addEventListener("seeking", () => {
  metrics.seekStart = performance.now();
});
video.addEventListener("seeked", () => {
  metrics.seeks.push({
    time: video.currentTime,
    ms: performance.now() - metrics.seekStart,
  });
  setStatus("seeked");
});
video.addEventListener("error", () => {
  setStatus("videoFailed");
});
(async () => {
  const grant = new URLSearchParams(location.hash.slice(1)).get("grant");
  history.replaceState(null, "", location.pathname);
  try {
    // Relative URLs keep a reverse-proxy path prefix (e.g. /host-a/video/...).
    const res = await fetch("../session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: location.pathname.split("/").pop(),
        grant,
        language,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatus(messages.en[data.errorCode] ? data.errorCode : "serviceError");
      return;
    }
    fileName = data.name;
    const target =
      data.kind === "audio" ? document.getElementById("audio") : video;
    if (target !== video) {
      video.hidden = true;
      target.hidden = false;
      target.addEventListener("playing", () => setStatus("playing"));
      target.addEventListener("pause", () =>
        setStatus(target.ended ? "ended" : "paused"),
      );
      target.addEventListener("ended", () => setStatus("ended"));
      target.addEventListener("error", () => setStatus("videoFailed"));
    }
    target.src = data.media;
    metrics.authorized = performance.now();
    setStatus("ready");
  } catch (e) {
    setStatus("serviceError");
  }
})();

// Temporary, session-authorized diagnostics. Never transmit grants or full URLs.
let diagnosticMedia = null,
  diagnosticTimer = null,
  lastDiagnostic = 0;
function reportPlayback(kind) {
  if (!diagnosticMedia || performance.now() - lastDiagnostic < 600) return;
  lastDiagnostic = performance.now();
  let bufferedAhead = 0;
  for (let i = 0; i < video.buffered.length; i++) {
    if (
      video.buffered.start(i) <= video.currentTime &&
      video.buffered.end(i) >= video.currentTime
    )
      bufferedAhead = video.buffered.end(i) - video.currentTime;
  }
  const quality = video.getVideoPlaybackQuality?.();
  const body = {
    kind,
    time: video.currentTime,
    duration: video.duration,
    bufferedAhead,
    readyState: video.readyState,
    networkState: video.networkState,
    stalls: metrics.stalls,
    droppedFrames: quality?.droppedVideoFrames || 0,
    totalFrames: quality?.totalVideoFrames || 0,
    elapsed: performance.now() - metrics.opened,
    firstFrameMs:
      metrics.firstFrame && metrics.firstPlay
        ? metrics.firstFrame - metrics.firstPlay
        : undefined,
    visibility: document.visibilityState,
    error: video.error ? `${video.error.code}: ${video.error.message}` : "",
    browser: navigator.userAgent,
    networkEstimateMbps: navigator.connection?.downlink,
    rtt: navigator.connection?.rtt,
  };
  fetch(diagnosticMedia + "/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
}
video.addEventListener("loadedmetadata", () => {
  diagnosticMedia = video.currentSrc || video.src;
  reportPlayback("metadata");
  clearInterval(diagnosticTimer);
  diagnosticTimer = setInterval(() => {
    if (!video.paused && !video.ended) reportPlayback("sample");
  }, 5000);
});
for (const event of [
  "playing",
  "waiting",
  "stalled",
  "pause",
  "seeked",
  "error",
])
  video.addEventListener(event, () => reportPlayback(event));
window.addEventListener("pagehide", () => {
  reportPlayback("pagehide");
  clearInterval(diagnosticTimer);
});
