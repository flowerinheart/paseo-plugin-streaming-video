import { spawn, execFile } from "node:child_process";
import { promises as fs, existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { WS_PROXY } from "./player-assets.mjs";

const run = promisify(execFile);
const common = [
  "-NT",
  "-o",
  "ExitOnForwardFailure=yes",
  "-o",
  "ServerAliveInterval=20",
  "-o",
  "ServerAliveCountMax=3",
  // A plugin has no terminal: never block on password or host-key prompts.
  "-o",
  "BatchMode=yes",
];
// Paseo bundles plugins, so the proxy is embedded and written next to the key.
const proxyScript = (gw) => path.join(path.dirname(gw.keyFile), "ssh-ws-proxy.mjs");

export function tunnelArgs(tunnel, localPort) {
  const args = [...common];
  if (tunnel.port) args.push("-p", String(tunnel.port));
  if (tunnel.args?.length) args.push(...tunnel.args);
  args.push(
    "-R",
    `127.0.0.1:${tunnel.remotePort}:127.0.0.1:${localPort}`,
    tunnel.user ? `${tunnel.user}@${tunnel.host}` : tunnel.host,
  );
  return args;
}

const quote = (s) => (/[\s"]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);

/** SSH to the shared gateway, publishing <socketDir>/<serverId>.sock. */
export function gatewayArgs(gw, localPort, node = process.execPath) {
  // -F none: the user's ~/.ssh/config must not change what the plugin runs.
  const args = [
    "-F",
    "none",
    ...common,
    "-o",
    "IdentitiesOnly=yes",
    "-o",
    "StreamLocalBindUnlink=yes",
    "-o",
    "StrictHostKeyChecking=accept-new",
    "-o",
    `UserKnownHostsFile=${quote(gw.knownHosts)}`,
    "-i",
    gw.keyFile,
    "-o",
    `CertificateFile=${quote(gw.keyFile + "-cert.pub")}`,
    "-p",
    String(gw.port),
  ];
  if (gw.proxy)
    args.push(
      "-o",
      `ProxyCommand=${quote(gw.node || node)} ${quote(proxyScript(gw))} ${gw.proxy}`,
    );
  args.push(
    ...(gw.args ?? []),
    "-R",
    `${gw.socketDir}/${gw.serverId}.sock:127.0.0.1:${localPort}`,
    `${gw.user}@${gw.host}`,
  );
  return args;
}

function keygenPath(sshPath) {
  const dir = path.dirname(sshPath);
  const name = process.platform === "win32" ? "ssh-keygen.exe" : "ssh-keygen";
  return dir !== "." && existsSync(path.join(dir, name))
    ? path.join(dir, name)
    : "ssh-keygen";
}

/** Creates the device key on first use; returns whether a signed cert exists. */
export async function ensureGatewayKey(gw) {
  await fs.mkdir(path.dirname(gw.keyFile), { recursive: true, mode: 0o700 });
  if (gw.proxy) await fs.writeFile(proxyScript(gw), WS_PROXY);
  if (!existsSync(gw.keyFile))
    await run(
      keygenPath(gw.sshPath),
      ["-q", "-t", "ed25519", "-N", "", "-C", `paseo-gw ${gw.serverId}`, "-f", gw.keyFile],
      { windowsHide: true },
    );
  return {
    publicKey: (await fs.readFile(gw.keyFile + ".pub", "utf8")).trim(),
    hasCert: existsSync(gw.keyFile + "-cert.pub"),
  };
}

/** Extract a public trycloudflare.com URL from cloudflared output, ignoring api.trycloudflare.com. */
export function parseQuickTunnelUrl(text) {
  const matches = String(text || "").match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/gi) || [];
  for (const url of matches) {
    if (!/^https:\/\/api\.trycloudflare\.com$/i.test(url)) return url.toLowerCase();
  }
  return null;
}

/**
 * Optional zero-VPS HTTPS quick tunnel for Paseo official relay users.
 * Runs `cloudflared tunnel --no-autoupdate --url http://127.0.0.1:<port>`.
 */
export class QuickTunnel {
  /** @param {{binaryPath?: string, targetUrl: string}} spec */
  constructor(spec, log = console) {
    this.spec = spec;
    this.log = log;
    this.child = null;
    this.timer = null;
    this.delay = 5000;
    this.stopped = false;
    this.state = "connecting";
    this.url = null;
    this.lastError = "";
  }
  start() {
    if (this.stopped) return;
    const started = Date.now();
    this.state = "connecting";
    this.url = null;
    const bin = this.spec.binaryPath || "cloudflared";
    const child = spawn(
      bin,
      ["tunnel", "--no-autoupdate", "--url", this.spec.targetUrl],
      { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
    );
    this.child = child;
    let output = "";
    const onData = (chunk) => {
      if (this.child !== child) return;
      output = (output + chunk).slice(-4000);
      const found = parseQuickTunnelUrl(output);
      if (found && !this.url) {
        this.url = found;
        this.state = "up";
        this.log.log(`[streaming-video] quick tunnel ready ${found}`);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    const fail = (reason, permanent = false) => {
      if (this.child !== child) return;
      this.child = null;
      this.url = null;
      this.state = permanent ? "missing" : "down";
      this.lastError = output.trim().split("\n").pop() || reason;
      if (this.stopped || permanent) return;
      if (Date.now() - started > 60000) this.delay = 5000;
      this.log.error(
        `[streaming-video] quick tunnel exited (${reason}); retry in ${this.delay / 1000}s`,
      );
      this.timer = setTimeout(() => this.start(), this.delay);
      this.delay = Math.min(this.delay * 2, 60000);
    };
    child.on("error", (e) => fail(e.code || e.message, e.code === "ENOENT"));
    child.on("exit", (code, signal) => fail(signal || `code ${code}`, false));
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.child?.kill();
    this.child = null;
    this.url = null;
  }
}

export class Tunnel {
  /** @param {{sshPath: string, args: string[], label: string, env?: object}} spec */
  constructor(spec, log = console) {
    this.spec = spec;
    this.log = log;
    this.child = null;
    this.timer = null;
    this.upTimer = null;
    this.delay = 5000;
    this.stopped = false;
    this.state = "connecting";
    this.lastError = "";
  }
  start() {
    if (this.stopped) return;
    const started = Date.now();
    this.state = "connecting";
    const child = spawn(this.spec.sshPath, this.spec.args, {
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true,
      env: { ...process.env, ...this.spec.env },
    });
    this.child = child;
    let stderr = "";
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
    child.on("spawn", () => {
      this.log.log(`[streaming-video] tunnel ${this.spec.label}`);
      // ExitOnForwardFailure exits quickly when the forward is refused.
      this.upTimer = setTimeout(() => {
        if (this.child === child) this.state = "up";
      }, 4000);
    });
    const retry = (reason) => {
      if (this.child !== child) return;
      this.child = null;
      clearTimeout(this.upTimer);
      this.state = "down";
      this.lastError = stderr.trim().split("\n").pop() || reason;
      if (this.stopped) return;
      if (Date.now() - started > 60000) this.delay = 5000;
      this.log.error(
        `[streaming-video] tunnel exited (${reason}); retry in ${this.delay / 1000}s ${stderr.trim()}`,
      );
      this.timer = setTimeout(() => this.start(), this.delay);
      this.delay = Math.min(this.delay * 2, 60000);
    };
    child.on("error", (e) => retry(e.code || e.message));
    child.on("exit", (code, signal) => retry(signal || `code ${code}`));
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.upTimer);
    this.child?.kill();
    this.child = null;
  }
}
