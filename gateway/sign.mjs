#!/usr/bin/env node
// Sign a daemon's gateway key: node gateway/sign.mjs <ca-private-key> <device.pub | "ssh-ed25519 ... paseo-gw srv_x"> [days]
// Prints the certificate; save it as $PASEO_HOME/streaming-video/gateway_ed25519-cert.pub.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const [ca, input, days = "365"] = process.argv.slice(2);
if (!ca || !input) {
  console.error("usage: node gateway/sign.mjs <ca-private-key> <device.pub | public key line> [days]");
  process.exit(2);
}
const line = (existsSync(input) ? readFileSync(input, "utf8") : input).trim();
const serverId = /\b(srv_[A-Za-z0-9_-]{4,64})\s*$/.exec(line)?.[1];
if (!/^ssh-ed25519 \S+/.test(line) || !serverId) {
  console.error("expected the key printed by the plugin: ssh-ed25519 <key> paseo-gw srv_<id>");
  process.exit(2);
}
const dir = mkdtempSync(path.join(os.tmpdir(), "paseo-gw-sign-"));
try {
  const pub = path.join(dir, "device.pub");
  writeFileSync(pub, line + "\n");
  execFileSync(
    "ssh-keygen",
    ["-q", "-s", ca, "-I", serverId, "-n", "paseo-gw", "-V", `+${Number(days)}d`, "-O", "clear", "-O", "permit-port-forwarding", pub],
    { stdio: ["inherit", "inherit", "inherit"], windowsHide: true },
  );
  process.stdout.write(readFileSync(path.join(dir, "device-cert.pub"), "utf8"));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
