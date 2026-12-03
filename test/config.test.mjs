import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  loadConfig,
  relayBaseUrl,
  resolvePublicBaseUrl,
} from "../server/config.mjs";
import {
  QuickTunnel,
  Tunnel,
  gatewayArgs,
  parseQuickTunnelUrl,
  tunnelArgs,
} from "../server/tunnel.mjs";
import { MediaService, lanAddress, tailscaleAddress } from "../server/media-service.mjs";

test("relay origin follows Paseo relay settings", () => {
  assert.equal(relayBaseUrl({}, {}), null);
  assert.equal(
    relayBaseUrl({ daemon: { relay: { endpoint: "relay.paseo.sh:443" } } }, {}),
    null,
  );
  const relay = { endpoint: "203.0.113.5:443", useTls: true };
  assert.equal(
    relayBaseUrl({ daemon: { relay } }, {}),
    "https://203.0.113.5",
  );
  assert.equal(
    relayBaseUrl({ daemon: { relay: { endpoint: "relay.example:8080" } } }, {}),
    "http://relay.example:8080",
  );
  assert.equal(
    relayBaseUrl(
      {
        daemon: {
          relay: { ...relay, publicEndpoint: "video.example:443" },
        },
      },
      {},
    ),
    "https://video.example",
  );
  assert.equal(
    relayBaseUrl(
      { daemon: { relay } },
      { PASEO_RELAY_PUBLIC_ENDPOINT: "env.example:8443" },
    ),
    "https://env.example:8443",
  );
  assert.equal(
    relayBaseUrl({ daemon: { relay: { ...relay, enabled: false } } }, {}),
    null,
  );
  assert.equal(
    relayBaseUrl({ daemon: { relay } }, { PASEO_RELAY_ENABLED: "false" }),
    null,
  );
});

test("config file is optional and public URL needs a route to the origin", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "paseo-home-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const env = { PASEO_HOME: home };
  const defaults = await loadConfig(env);
  assert.deepEqual(defaults.allowedRoots, [os.homedir()]);
  assert.equal(defaults.cacheDir, path.join(home, "streaming-video-cache"));
  assert.equal(defaults.relayMode, "auto");
  assert.equal(defaults.effectiveRelayMode, "official");
  assert.equal(defaults.lan, true);
  assert.equal(defaults.tunnel, null);
  await fs.writeFile(
    path.join(home, "config.json"),
    JSON.stringify({
      daemon: { relay: { endpoint: "203.0.113.5:443", useTls: true } },
    }),
  );
  assert.equal(await resolvePublicBaseUrl(defaults, env), null);
  await fs.writeFile(
    path.join(home, "streaming-video.json"),
    "\uFEFF" + JSON.stringify({ tunnel: { host: "video-tunnel" } }),
  );
  const tunnelled = await loadConfig(env);
  assert.equal(tunnelled.tunnel.remotePort, 18080);
  assert.equal(
    await resolvePublicBaseUrl(tunnelled, env),
    "https://203.0.113.5",
  );
  await fs.writeFile(
    path.join(home, "streaming-video.json"),
    JSON.stringify({ tunnel: { host: "video-tunnel" }, publicPath: "media/" }),
  );
  assert.equal(
    await resolvePublicBaseUrl(await loadConfig(env), env),
    "https://203.0.113.5/media",
  );
  assert.deepEqual(tunnelArgs(tunnelled.tunnel, 9781).slice(-3), [
    "-R",
    "127.0.0.1:18080:127.0.0.1:9781",
    "video-tunnel",
  ]);
  await fs.writeFile(
    path.join(home, "streaming-video.json"),
    JSON.stringify({ publicBaseUrl: "https://video.example/" }),
  );
  assert.equal(
    await resolvePublicBaseUrl(await loadConfig(env), env),
    "https://video.example",
  );
  await fs.writeFile(path.join(home, "streaming-video.json"), "{");
  await assert.rejects(loadConfig(env), { code: "configInvalid" });
});

test("tunnel retries a failed ssh and stops cleanly", async () => {
  const errors = [];
  const tunnel = new Tunnel(
    { sshPath: path.join(os.tmpdir(), "no-ssh-here"), args: [], label: "x" },
    { log() {}, error: (m) => errors.push(m) },
  );
  tunnel.start();
  await new Promise((r) => setTimeout(r, 200));
  assert.match(errors[0], /retry in 5s/);
  assert.equal(tunnel.state, "down");
  assert.ok(tunnel.timer);
  tunnel.stop();
  assert.equal(tunnel.child, null);
});

test("gateway derives host and path from the relay and server id", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "paseo-gw-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  await fs.writeFile(
    path.join(home, "config.json"),
    JSON.stringify({
      daemon: { relay: { endpoint: "203.0.113.5:443", useTls: true } },
    }),
  );
  await fs.writeFile(path.join(home, "server-id"), "srv_Abc123\n");
  await fs.writeFile(
    path.join(home, "streaming-video.json"),
    JSON.stringify({ gateway: { proxy: "relay" }, tunnel: { host: "ignored" } }),
  );
  const config = await loadConfig({ PASEO_HOME: home });
  assert.equal(config.tunnel, null);
  const gw = config.gateway;
  assert.equal(gw.host, "203.0.113.5");
  assert.equal(gw.publicBaseUrl, "https://203.0.113.5/v/srv_Abc123");
  assert.equal(gw.proxy, "wss://203.0.113.5/ssh");
  const args = gatewayArgs(gw, 9781, "/usr/bin/node");
  assert.deepEqual(args.slice(0, 2), ["-F", "none"]);
  assert.deepEqual(args.slice(-3), [
    "-R",
    "/run/paseo-gw/srv_Abc123.sock:127.0.0.1:9781",
    "paseo-gw@203.0.113.5",
  ]);
  assert.ok(args.some((a) => /^ProxyCommand=\/usr\/bin\/node .*ssh-ws-proxy\.mjs wss:\/\/203\.0\.113\.5\/ssh$/.test(a)));
  assert.ok(args.includes(`CertificateFile=${gw.keyFile}-cert.pub`) || args.some((a) => a.startsWith("CertificateFile=")));
});

test("lan address picks a private IPv4 only", () => {
  assert.equal(
    lanAddress({
      lo: [{ family: "IPv4", internal: true, address: "127.0.0.1" }],
      vpn: [{ family: "IPv4", internal: false, address: "100.64.1.2" }],
      wifi: [{ family: "IPv4", internal: false, address: "192.168.1.20" }],
    }),
    "192.168.1.20",
  );
  assert.equal(lanAddress({}), null);
});

test("default port moves when taken; explicit port does not", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "video-port-"));
  const first = new MediaService({ allowedRoots: [dir], cacheDir: dir, port: 0 });
  await first.start();
  t.after(async () => {
    first.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const taken = first.port;
  const moved = new MediaService({
    allowedRoots: [dir],
    cacheDir: dir,
    defaultPort: taken,
  });
  await moved.start();
  t.after(() => moved.close());
  assert.notEqual(moved.port, taken);
  assert.equal(moved.localBaseUrl, `http://127.0.0.1:${moved.port}`);
  const fixed = new MediaService({ allowedRoots: [dir], cacheDir: dir, port: taken });
  await assert.rejects(fixed.start(), { code: "portInUse" });
  fixed.close();
  await assert.rejects(
    new MediaService({ allowedRoots: [path.join(dir, "missing")], cacheDir: dir }).start(),
    { code: "allowedRoots" },
  );
});

test("gateway/sign.mjs issues a paseo-gw certificate bound to the server id", async (t) => {
  const { execFileSync } = await import("node:child_process");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "paseo-sign-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const ca = path.join(dir, "ca"), dev = path.join(dir, "dev");
  for (const [f, c] of [[ca, "ca"], [dev, "paseo-gw srv_Test1234"]])
    execFileSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-C", c, "-f", f]);
  const cert = execFileSync(process.execPath, ["gateway/sign.mjs", ca, dev + ".pub", "7"], { encoding: "utf8" });
  await fs.writeFile(dev + "-cert.pub", cert);
  const info = execFileSync("ssh-keygen", ["-L", "-f", dev + "-cert.pub"], { encoding: "utf8" });
  assert.match(info, /Key ID: "srv_Test1234"/);
  assert.match(info, /Principals:\s+paseo-gw/);
  assert.match(info, /Extensions:\s+permit-port-forwarding\s*$/);
});

test("relayMode supports official mode and per-user vps config (gateway, tunnel, direct)", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "paseo-modes-"));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const env = { PASEO_HOME: home };
  await fs.writeFile(path.join(home, "server-id"), "srv_UserHost1\n");

  // 1. Explicit VPS gateway with per-user URL and SSH port
  await fs.writeFile(
    path.join(home, "streaming-video.json"),
    JSON.stringify({
      relayMode: "vps",
      vps: {
        url: "https://video.example.com:8443",
        port: 2222,
        user: "gwuser",
        transport: "gateway",
        proxy: "relay",
      },
    }),
  );
  const vpsGw = await loadConfig(env);
  assert.equal(vpsGw.effectiveRelayMode, "vps");
  assert.equal(vpsGw.gateway.host, "video.example.com");
  assert.equal(vpsGw.gateway.port, 2222);
  assert.equal(vpsGw.gateway.user, "gwuser");
  assert.equal(
    vpsGw.gateway.publicBaseUrl,
    "https://video.example.com:8443/v/srv_UserHost1",
  );
  assert.equal(vpsGw.gateway.proxy, "wss://video.example.com/ssh");

  // 2. Explicit VPS single-host tunnel with custom SSH port and user
  await fs.writeFile(
    path.join(home, "streaming-video.json"),
    JSON.stringify({
      relayMode: "vps",
      vps: {
        url: "https://media.example.org",
        host: "media.example.org",
        user: "deploy",
        sshPort: 2200,
        remotePort: 19090,
        transport: "tunnel",
      },
    }),
  );
  const vpsTun = await loadConfig(env);
  assert.equal(vpsTun.effectiveRelayMode, "vps");
  assert.equal(vpsTun.gateway, null);
  assert.equal(vpsTun.tunnel.remotePort, 19090);
  assert.equal(vpsTun.tunnel.port, 2200);
  assert.equal(vpsTun.tunnel.user, "deploy");
  assert.equal(await resolvePublicBaseUrl(vpsTun, env), "https://media.example.org");
  const tArgs = tunnelArgs(vpsTun.tunnel, 9780);
  assert.ok(tArgs.includes("-p") && tArgs.includes("2200"));
  assert.equal(tArgs.at(-1), "deploy@media.example.org");

  // 3. Explicit VPS direct reverse proxy
  await fs.writeFile(
    path.join(home, "streaming-video.json"),
    JSON.stringify({
      relayMode: "vps",
      vps: { url: "https://direct.example.net/stream/", transport: "direct" },
    }),
  );
  const vpsDirect = await loadConfig(env);
  assert.equal(vpsDirect.gateway, null);
  assert.equal(vpsDirect.tunnel, null);
  assert.equal(
    await resolvePublicBaseUrl(vpsDirect, env),
    "https://direct.example.net/stream",
  );

  // 4. Official mode ignores VPS settings
  await fs.writeFile(
    path.join(home, "streaming-video.json"),
    JSON.stringify({
      relayMode: "official",
      official: { quickTunnel: true, maxRelayBytes: 64 * 1024 * 1024 },
      vps: { url: "https://video.example.com", transport: "direct" },
    }),
  );
  const official = await loadConfig(env);
  assert.equal(official.effectiveRelayMode, "official");
  assert.equal(official.gateway, null);
  assert.equal(official.tunnel, null);
  assert.equal(await resolvePublicBaseUrl(official, env), null);
  assert.equal(official.official.quickTunnel, true);
  assert.equal(official.official.maxRelayBytes, 64 * 1024 * 1024);

  // 5. Invalid relayMode rejected
  await fs.writeFile(
    path.join(home, "streaming-video.json"),
    JSON.stringify({ relayMode: "unknown" }),
  );
  await assert.rejects(loadConfig(env), { code: "configInvalid" });
});

test("tailscaleAddress and quick tunnel URL parsing", async () => {
  assert.equal(
    tailscaleAddress({
      lo: [{ family: "IPv4", internal: true, address: "127.0.0.1" }],
      wifi: [{ family: "IPv4", internal: false, address: "192.168.1.20" }],
      ts: [{ family: "IPv4", internal: false, address: "100.88.12.34" }],
    }),
    "100.88.12.34",
  );
  assert.equal(
    parseQuickTunnelUrl(
      "INF Requesting new quick Tunnel on api.trycloudflare.com\nINF | https://fast-cat-123.trycloudflare.com |",
    ),
    "https://fast-cat-123.trycloudflare.com",
  );
  assert.equal(parseQuickTunnelUrl("https://api.trycloudflare.com"), null);

  const qt = new QuickTunnel(
    { binaryPath: path.join(os.tmpdir(), "no-cloudflared-here"), targetUrl: "http://127.0.0.1:9780" },
    { log() {}, error() {} },
  );
  qt.start();
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(qt.state, "missing");
  qt.stop();
});
