// End-to-end check against the running local daemon: plugin RPC -> link -> session -> Range.
// Usage: node scripts/smoke.mjs <directory inside allowedRoots> [daemon host:port]
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { createHostClient } from "@getpaseo/client/node";
import { paseoHome } from "../server/config.mjs";

const run = promisify(execFile);
const dir = process.argv[2];
if (!dir) throw new Error("usage: node scripts/smoke.mjs <allowed directory> [host:port]");
const host = process.argv.slice(3).find((a) => !a.startsWith("--")) || "127.0.0.1:6767";
const file = path.join(dir, `paseo-smoke-${crypto.randomBytes(4).toString("hex")}.mp4`);
const check = (ok, label) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}`);
  if (!ok) process.exitCode = 1;
};

await run(process.env.FFMPEG_PATH || "ffmpeg", [
  "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=25",
  "-f", "lavfi", "-i", "sine=frequency=440",
  "-t", "4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file,
], { windowsHide: true });
const client = createHostClient(host, {
  clientId: `streaming-video-smoke-${crypto.randomUUID()}`,
  clientType: "cli",
  localCredential: () =>
    fs.readFile(path.join(paseoHome(), "local-credential"), "utf8").then((s) => s.trim(), () => undefined),
});
try {
  await client.connect();
  const prepare = (p, language = "en") =>
    client.invokePluginRpc("streaming-video", "streaming-video.prepare", { path: p, language });
  const info = await prepare(file, "zh");
  // --lan exercises the same-network link instead of the primary one.
  const link = process.argv.includes("--lan") ? info.lanUrl : info.url;
  console.log(`transport ${info.transport}${info.warning ? ` (warning: ${info.warning})` : ""}`);
  check(Boolean(link), "requested link is offered");
  console.log(`link ${link.replace(/#.*/, "#grant=…")}`);
  check(info.size > 0 && info.duration > 3, "prepare RPC returns metadata");
  const url = new URL(link),
    origin = url.origin,
    id = url.pathname.split("/").pop(),
    grant = new URLSearchParams(url.hash.slice(1)).get("grant");
  const page = await fetch(url);
  check(page.ok && (await page.text()).includes("player.js"), "watch page served");
  check((await fetch(new URL("../player.js", url))).ok, "player script served");
  const session = await fetch(new URL("../session", url), {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ id, grant }),
  });
  check(session.status === 200, "grant redeemed for session");
  const cookie = session.headers.get("set-cookie")?.split(";")[0];
  const head = await fetch(new URL(`../assets/${id}`, url), { method: "HEAD", headers: { cookie } });
  check(head.headers.get("content-length") === String(info.size), "full length advertised");
  const part = await fetch(new URL(`../assets/${id}`, url), { headers: { cookie, Range: "bytes=0-1023" } });
  const bytes = Buffer.from(await part.arrayBuffer());
  check(part.status === 206 && bytes.length === 1024, "Range request returns 206 with exact bytes");
  // faststart: moov must precede mdat so playback starts from the first bytes.
  const boxes = [];
  for (let pos = 0; pos + 8 <= bytes.length; ) {
    boxes.push(bytes.toString("ascii", pos + 4, pos + 8));
    const n = bytes.readUInt32BE(pos);
    if (n < 8) break;
    pos += n;
  }
  check(boxes.includes("moov") || !boxes.includes("mdat"), `served file is faststart (${boxes.join(",")})`);
  const tail = await fetch(new URL(`../assets/${id}`, url), { headers: { cookie, Range: "bytes=-100" } });
  check(tail.status === 206 && (await tail.arrayBuffer()).byteLength === 100, "seek-style suffix range works");
  check((await fetch(new URL(`../assets/${id}`, url))).status === 403, "no cookie is rejected");
  const outside = path.join(os.tmpdir(), path.basename(file));
  await fs.copyFile(file, outside);
  try {
    await prepare(outside, "zh");
    check(false, "file outside allowedRoots rejected");
  } catch (error) {
    check(/不在允许目录/.test(error.message), `file outside allowedRoots rejected (${error.message})`);
  } finally {
    await fs.rm(outside, { force: true });
  }
} finally {
  await client.close?.();
  await fs.rm(file, { force: true });
}
process.exit();
