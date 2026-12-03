import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { MediaService, range } from "../server/media-service.mjs";
const run = promisify(execFile);
test("single range semantics", () => {
  assert.deepEqual(range("bytes=2-4", 10), { start: 2, end: 4 });
  assert.deepEqual(range("bytes=-3", 10), { start: 7, end: 9 });
  assert.deepEqual(range("bytes=5-", 10), { start: 5, end: 9 });
  assert.equal(range("bytes=10-", 10), false);
  assert.equal(range("bytes=0-1,3-4", 10), null);
  assert.equal(range("bytes=-0", 10), false);
});
test("authenticated HTTP, exact ranges, remux and changed-source revocation", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "stream-video-")),
    file = path.join(dir, "test.mp4");
  await run("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=160x90:rate=15",
    "-t",
    "2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    file,
  ]);
  const service = new MediaService({
    allowedRoots: [dir],
    cacheDir: path.join(dir, "cache"),
    port: 0,
    publicBaseUrl: "http://127.0.0.1",
  });
  await service.start();
  const base = `http://127.0.0.1:${service.server.address().port}`;
  service.config.publicBaseUrl = base;
  t.after(async () => {
    service.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const info = await service.prepare(file),
    u = new URL(info.url),
    id = u.pathname.split("/").pop(),
    grant = new URLSearchParams(u.hash.slice(1)).get("grant");
  assert.notEqual(service.assets.get(id).file, file);
  let res = await fetch(base + `/video/assets/${id}`);
  assert.equal(res.status, 403);
  const authorize = () =>
    fetch(base + "/video/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, grant }),
    });
  res = await authorize();
  assert.equal(res.status, 200);
  const cookie = res.headers.get("set-cookie").split(";")[0];
  assert.equal((await authorize()).status, 403);
  const bytes = await fs.readFile(service.assets.get(id).file);
  res = await fetch(base + `/video/assets/${id}`, {
    headers: { cookie, Range: "bytes=10-29" },
  });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("content-range"), `bytes 10-29/${bytes.length}`);
  assert.deepEqual(
    Buffer.from(await res.arrayBuffer()),
    bytes.subarray(10, 30),
  );
  const etag = res.headers.get("etag");
  res = await fetch(base + `/video/assets/${id}`, {
    method: "HEAD",
    headers: { cookie, Range: "bytes=-12" },
  });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("content-length"), "12");
  assert.equal((await res.arrayBuffer()).byteLength, 0);
  res = await fetch(base + `/video/assets/${id}`, {
    headers: { cookie, Range: `bytes=${bytes.length}-` },
  });
  assert.equal(res.status, 416);
  res = await fetch(base + `/video/assets/${id}`, {
    headers: { cookie, Range: "bytes=0-2", "If-Range": '"wrong"' },
  });
  assert.equal(res.status, 200);
  await res.arrayBuffer();
  res = await fetch(base + `/video/assets/${id}`, {
    headers: { cookie, Range: "bytes=0-2", "If-Range": etag },
  });
  assert.equal(res.status, 206);
  await res.arrayBuffer();
  // Earlier responses may still be closing; their decrement must not race the forced limit.
  while (service.active) await new Promise((r) => setTimeout(r, 10));
  service.active = 4;
  res = await fetch(base + `/video/assets/${id}`, { headers: { cookie } });
  assert.equal(res.status, 429);
  service.active = 0;
  const outsideDir = await fs.mkdtemp(path.join(os.tmpdir(), "outside-")),
    outside = path.join(outsideDir, "outside.mp4");
  t.after(() => fs.rm(outsideDir, { recursive: true, force: true }));
  await fs.copyFile(file, outside);
  await assert.rejects(service.prepare(outside), /allowed directories/);
  const escape = path.join(dir, "escape.mp4");
  try {
    await fs.symlink(outside, escape);
  } catch (error) {
    // Unprivileged Windows accounts cannot create symlinks.
    if (error.code !== "EPERM") throw error;
  }
  if (await fs.lstat(escape).catch(() => null))
    await assert.rejects(service.prepare(escape), /allowed directories/);
  const again = await service.prepare(file);
  assert.equal(new URL(again.url).pathname, u.pathname);
  const expiredGrant = new URLSearchParams(
    new URL(again.url).hash.slice(1),
  ).get("grant");
  service.grants.get(expiredGrant).expires = 0;
  res = await fetch(base + "/video/session", {
    method: "POST",
    body: JSON.stringify({ id, grant: expiredGrant }),
  });
  assert.equal(res.status, 403);
  await fs.appendFile(file, "changed");
  res = await fetch(base + `/video/assets/${id}`, { headers: { cookie } });
  assert.equal(res.status, 410);
});
test("mp3 plays in the browser session as audio/mpeg", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "stream-mp3-")),
    file = path.join(dir, "tone.mp3");
  await run("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=1",
    "-c:a",
    "libmp3lame",
    "-q:a",
    "7",
    file,
  ]);
  const service = new MediaService({
    allowedRoots: [dir],
    cacheDir: path.join(dir, "cache"),
    port: 0,
    publicBaseUrl: "http://127.0.0.1",
  });
  await service.start();
  const base = `http://127.0.0.1:${service.server.address().port}`;
  service.config.publicBaseUrl = base;
  t.after(async () => {
    service.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const info = await service.prepare(file),
    u = new URL(info.url),
    id = u.pathname.split("/").pop(),
    grant = new URLSearchParams(u.hash.slice(1)).get("grant");
  assert.equal(service.assets.get(id).file, file);
  assert.equal(service.assets.get(id).contentType, "audio/mpeg");
  const page = await fetch(base + `/video/watch/${id}`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<audio id="audio"/);
  const session = await fetch(base + "/video/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, grant }),
  });
  assert.equal(session.status, 200);
  const body = await session.json();
  assert.equal(body.kind, "audio");
  const cookie = session.headers.get("set-cookie").split(";")[0];
  const media = await fetch(base + `/video/assets/${id}`, {
    headers: { cookie, Range: "bytes=0-2" },
  });
  assert.equal(media.status, 206);
  assert.equal(media.headers.get("content-type"), "audio/mpeg");
  assert.equal((await media.arrayBuffer()).byteLength, 3);
  const wav = path.join(dir, "nope.wav");
  await fs.writeFile(wav, "not-audio");
  await assert.rejects(service.prepare(wav), /MP3/);
});
test("cancelled transfer closes file stream without reading whole file", async (t) => {
  const { default: http } = await import("node:http");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "video-cancel-")),
    file = path.join(dir, "large.mp4");
  const h = await fs.open(file, "w");
  await h.truncate(64 * 1024 ** 2);
  await h.close();
  const stat = await fs.stat(file, { bigint: true }),
    snapshot = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
  const service = new MediaService({
    allowedRoots: [dir],
    cacheDir: path.join(dir, "cache"),
    port: 0,
    publicBaseUrl: "http://127.0.0.1",
  });
  await service.start();
  t.after(async () => {
    service.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  service.assets.set("test", {
    id: "test",
    source: file,
    file,
    snapshot,
    servedSnapshot: snapshot,
    size: Number(stat.size),
    etag: '"test"',
  });
  service.sessions.set("session", { id: "test", expires: Date.now() + 10000 });
  const response = await new Promise((ok, no) =>
    http
      .get(
        `http://127.0.0.1:${service.server.address().port}/video/assets/test`,
        { headers: { cookie: "paseo_video_test=session" } },
        ok,
      )
      .on("error", no),
  );
  response.pause();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(service.active, 1);
  const stream = [...service.streams][0];
  assert.ok(stream.bytesRead < 8 * 1024 ** 2, `read ${stream.bytesRead} bytes`);
  response.destroy();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(service.active, 0);
  assert.equal(service.streams.size, 0);
});
test('diagnostics preserve wall clock and require the asset session',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'video-diag-')),log=path.join(dir,'events.jsonl');
 const service=new MediaService({allowedRoots:[dir],cacheDir:path.join(dir,'cache'),port:0,publicBaseUrl:'http://127.0.0.1',diagnosticsPath:log});await service.start();t.after(async()=>{service.close();await fs.rm(dir,{recursive:true,force:true});});
 service.assets.set('test',{id:'test'});service.sessions.set('session',{id:'test',expires:Date.now()+10000});const endpoint=`http://127.0.0.1:${service.server.address().port}/video/assets/test/events`;
 assert.equal((await fetch(endpoint,{method:'POST',body:'{}'})).status,403);
 const res=await fetch(endpoint,{method:'POST',headers:{cookie:'paseo_video_test=session'},body:JSON.stringify({time:4.5,kind:'waiting',bufferedAhead:0,readyState:2,grant:'never-log-this',path:'/never-log-this'})});assert.equal(res.status,204);
 await new Promise(r=>setTimeout(r,30));const content=await fs.readFile(log,'utf8'),row=content.split('\n').filter(Boolean).map(JSON.parse).find(r=>r.event==='player');assert.ok(Number.isFinite(Date.parse(row.time)));assert.equal(row.position,4.5);assert.equal(row.bufferedAhead,0);assert.ok(!content.includes('never-log-this'));assert.ok(!content.includes('paseo_video_test=session'));
});
test("works out of the box without ffmpeg/ffprobe and streams chunks via official relay RPC", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "video-zero-cfg-"));
  const file = path.join(dir, "sample.mp4");
  const payload = Buffer.from("0123456789abcdef".repeat(64));
  await fs.writeFile(file, payload);
  const service = new MediaService({
    allowedRoots: [dir],
    cacheDir: path.join(dir, "cache"),
    port: 0,
    lan: true,
    ffprobePath: path.join(os.tmpdir(), "missing-ffprobe-bin"),
    ffmpegPath: path.join(os.tmpdir(), "missing-ffmpeg-bin"),
    official: { maxRelayBytes: 1024 * 1024 },
  });
  await service.start();
  t.after(async () => {
    service.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const prepared = await service.prepare(file);
  assert.equal(prepared.name, "sample.mp4");
  assert.equal(prepared.size, payload.length);
  assert.equal(prepared.relayPlayable, true);
  assert.ok(prepared.assetId && prepared.relayToken);

  const chunks = [];
  let offset = 0;
  let done = false;
  while (!done) {
    const res = await service.readChunk(
      prepared.assetId,
      prepared.relayToken,
      offset,
      300,
    );
    chunks.push(Buffer.from(res.dataBase64, "base64"));
    offset += res.length;
    done = res.done;
  }
  assert.deepEqual(Buffer.concat(chunks), payload);
  await assert.rejects(
    service.readChunk(prepared.assetId, "wrong-token", 0, 100),
    /expired|失效/,
  );

  // Enforce relay size cap
  service.config.official.maxRelayBytes = 100;
  await assert.rejects(
    service.readChunk(prepared.assetId, prepared.relayToken, 0, 100),
    /cap|上限/,
  );
});
