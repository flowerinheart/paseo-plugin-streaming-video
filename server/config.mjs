import { promises as fs, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const HOSTED_RELAY = "relay.paseo.sh:443";
export const DEFAULT_PORT = 9780;
export const DEFAULT_MAX_RELAY_BYTES = 128 * 1024 * 1024;
export const VALID_RELAY_MODES = new Set(["auto", "official", "vps"]);

export function paseoHome(env = process.env) {
  return env.PASEO_HOME || path.join(os.homedir(), ".paseo");
}

async function readJson(file) {
  let text;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    const error = new Error(`Invalid JSON in ${file}`);
    error.code = "configInvalid";
    throw error;
  }
}

function flag(value, fallback) {
  if (value === undefined || value === "") return fallback;
  if (typeof value === "boolean") return value;
  return !/^(0|false|no|off)$/i.test(String(value));
}

function defaultSsh(env) {
  if (process.platform !== "win32") return "ssh";
  const root = env.SystemRoot || env.windir || "C:\\Windows";
  const builtin = path.join(root, "System32", "OpenSSH", "ssh.exe");
  return existsSync(builtin) ? builtin : "ssh";
}

function normalizeUrl(raw) {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return {
      url: trimmed,
      origin: parsed.origin,
      host: parsed.hostname,
      pathname: parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, ""),
    };
  } catch {
    return null;
  }
}

function normalizePathPrefix(raw) {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw.replace(/^\/+|\/+$/g, "");
  return cleaned ? `/${cleaned}` : "";
}

/**
 * Origin that serves `/video/` for remote browsers, following Paseo's own
 * relay resolution (env overrides config.json). The hosted Paseo relay
 * (`relay.paseo.sh:443`) does not proxy plugin HTTP endpoints, so it yields null.
 */
export function relayBaseUrl(paseoConfig, env = process.env) {
  const relay = paseoConfig?.daemon?.relay ?? {};
  if (!flag(env.PASEO_RELAY_ENABLED, relay.enabled ?? true)) return null;
  const endpoint = env.PASEO_RELAY_ENDPOINT || relay.endpoint || HOSTED_RELAY;
  const publicEndpoint =
    env.PASEO_RELAY_PUBLIC_ENDPOINT || relay.publicEndpoint || endpoint;
  if (publicEndpoint === HOSTED_RELAY) return null;
  const useTls = flag(
    env.PASEO_RELAY_USE_TLS,
    relay.useTls ?? endpoint === HOSTED_RELAY,
  );
  const publicUseTls = flag(
    env.PASEO_RELAY_PUBLIC_USE_TLS,
    relay.publicUseTls ?? useTls,
  );
  try {
    return new URL(`${publicUseTls ? "https" : "http"}://${publicEndpoint}`)
      .origin;
  } catch {
    return null;
  }
}

export async function readServerId(home) {
  try {
    const id = (await fs.readFile(path.join(home, "server-id"), "utf8")).trim();
    return /^srv_[A-Za-z0-9_-]{4,64}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

function parseRelayMode(raw) {
  if (raw === undefined || raw === null || raw === "") return "auto";
  const value = String(raw).trim().toLowerCase();
  if (!VALID_RELAY_MODES.has(value)) {
    const error = new Error(`Invalid relayMode: ${raw}`);
    error.code = "configInvalid";
    throw error;
  }
  return value;
}

/**
 * Resolve user-supplied `vps` config (plus backward-compatible `gateway`,
 * `tunnel`, and `publicBaseUrl` fields) from the user's own config file.
 */
function buildVpsConfig(file, paseo, serverId, home, env, sshPath) {
  const dir = path.join(home, "streaming-video");
  const relayOrigin = relayBaseUrl(paseo, env);
  const vps = file.vps && typeof file.vps === "object" ? file.vps : null;
  const parsedVpsUrl = normalizeUrl(vps?.url || vps?.origin);
  const publicPath = normalizePathPrefix(vps?.publicPath ?? file.publicPath);

  // 1. Explicit `vps` block takes priority over legacy fields.
  if (vps) {
    const transport = (
      vps.transport ||
      (vps.remotePort !== undefined
        ? "tunnel"
        : vps.socketDir || vps.keyFile || vps.proxy || vps.user === "paseo-gw"
          ? "gateway"
          : parsedVpsUrl && !vps.host
            ? "direct"
            : "gateway")
    )
      .toString()
      .toLowerCase();

    const origin = parsedVpsUrl?.origin || relayOrigin;
    const host = vps.host || parsedVpsUrl?.host || (origin && new URL(origin).hostname) || null;
    const baseUrl = parsedVpsUrl?.url || (origin ? origin + publicPath : null);

    if (transport === "direct") {
      return {
        gateway: null,
        tunnel: null,
        publicBaseUrl: baseUrl,
        publicPath,
      };
    }

    if (transport === "tunnel") {
      return {
        gateway: null,
        tunnel: host
          ? {
              host,
              user: vps.user || undefined,
              port: vps.sshPort ?? vps.port ?? undefined,
              remotePort: vps.remotePort ?? 18080,
              args: vps.args,
              sshPath: vps.sshPath || sshPath,
            }
          : null,
        publicBaseUrl: baseUrl,
        publicPath,
      };
    }

    // Default VPS transport: multi-host SSH gateway (`/v/<serverId>`).
    const gwOrigin = parsedVpsUrl?.origin || relayOrigin;
    const gwHost = vps.host || parsedVpsUrl?.host || (gwOrigin && new URL(gwOrigin).hostname) || null;
    return {
      gateway: {
        user: vps.user || "paseo-gw",
        port: vps.sshPort ?? vps.port ?? 22,
        socketDir: vps.socketDir || "/run/paseo-gw",
        args: vps.args,
        node: vps.node,
        host: gwHost,
        serverId,
        sshPath: vps.sshPath || sshPath,
        keyFile: vps.keyFile || path.join(dir, "gateway_ed25519"),
        knownHosts: path.join(dir, "known_hosts"),
        proxy:
          vps.proxy === "relay"
            ? gwHost && `wss://${gwHost}/ssh`
            : vps.proxy || null,
        publicBaseUrl: gwOrigin && serverId ? `${gwOrigin}/v/${serverId}` : null,
      },
      tunnel: null,
      publicBaseUrl: null,
      publicPath,
    };
  }

  // 2. Backward-compatible `gateway` / `tunnel` / `publicBaseUrl`.
  let gateway = null;
  if (file.gateway) {
    const origin =
      file.gateway.origin?.replace(/\/+$/, "") || relayOrigin;
    const host = file.gateway.host || (origin && new URL(origin).hostname) || null;
    gateway = {
      user: "paseo-gw",
      port: 22,
      socketDir: "/run/paseo-gw",
      ...file.gateway,
      host,
      serverId,
      sshPath,
      keyFile: file.gateway.keyFile || path.join(dir, "gateway_ed25519"),
      knownHosts: path.join(dir, "known_hosts"),
      proxy:
        file.gateway.proxy === "relay"
          ? host && `wss://${host}/ssh`
          : file.gateway.proxy || null,
      publicBaseUrl: origin && serverId ? `${origin}/v/${serverId}` : null,
    };
  }

  const tunnel =
    !gateway && file.tunnel?.host
      ? { remotePort: 18080, ...file.tunnel, sshPath }
      : null;

  return {
    gateway,
    tunnel,
    publicBaseUrl: file.publicBaseUrl?.replace(/\/+$/, "") || null,
    publicPath,
  };
}

export async function loadConfig(env = process.env) {
  const home = paseoHome(env);
  const configPath = path.join(home, "streaming-video.json");
  const file = (await readJson(configPath)) ?? {};
  const relayMode = parseRelayMode(
    env.PASEO_STREAMING_VIDEO_RELAY_MODE ?? file.relayMode,
  );
  const sshPath =
    file.vps?.sshPath || file.gateway?.sshPath || file.tunnel?.sshPath || defaultSsh(env);

  const hasExplicitVps = Boolean(
    file.vps ||
      file.gateway ||
      file.tunnel?.host ||
      (file.publicBaseUrl && file.publicBaseUrl !== "relay"),
  );
  const effectiveRelayMode =
    relayMode === "auto" ? (hasExplicitVps ? "vps" : "official") : relayMode;

  let gateway = null;
  let tunnel = null;
  let publicBaseUrl = null;
  let publicPath = normalizePathPrefix(file.publicPath);

  if (effectiveRelayMode === "vps") {
    const paseo = await readJson(path.join(home, "config.json")).catch(
      () => null,
    );
    const serverId = await readServerId(home);
    const resolved = buildVpsConfig(file, paseo, serverId, home, env, sshPath);
    gateway = resolved.gateway;
    tunnel = resolved.tunnel;
    publicBaseUrl = resolved.publicBaseUrl;
    publicPath = resolved.publicPath;
  }

  const official = {
    quickTunnel: flag(file.official?.quickTunnel, false),
    cloudflaredPath:
      file.official?.cloudflaredPath || env.CLOUDFLARED_PATH || "cloudflared",
    maxRelayBytes:
      Number(file.official?.maxRelayBytes) > 0
        ? Number(file.official.maxRelayBytes)
        : DEFAULT_MAX_RELAY_BYTES,
  };

  return {
    home,
    configPath,
    relayMode,
    effectiveRelayMode,
    port: file.port,
    // Default LAN access to true so brand-new users can play on same Wi-Fi immediately.
    lan: flag(file.lan, true),
    publicBaseUrl,
    publicPath,
    localBaseUrl: file.localBaseUrl?.replace(/\/+$/, "") || null,
    allowedRoots: file.allowedRoots?.length
      ? file.allowedRoots
      : [os.homedir()],
    cacheDir: file.cacheDir || path.join(home, "streaming-video-cache"),
    cacheBudget: file.cacheBudget || 2 * 1024 ** 3,
    ffmpegPath: file.ffmpegPath || env.FFMPEG_PATH || "ffmpeg",
    ffprobePath: file.ffprobePath || env.FFPROBE_PATH || "ffprobe",
    diagnosticsPath: file.diagnosticsPath,
    gateway,
    tunnel,
    official,
  };
}

/**
 * Re-read Paseo's relay config when in VPS mode so self-hosted relay changes
 * apply without reloading the plugin. Official mode never uses a VPS origin.
 */
export async function resolvePublicBaseUrl(config, env = process.env) {
  if (config.effectiveRelayMode === "official") return null;
  if (config.publicBaseUrl && config.publicBaseUrl !== "relay")
    return config.publicBaseUrl;
  if (config.publicBaseUrl !== "relay" && !config.tunnel) return null;
  const paseo = await readJson(path.join(config.home, "config.json")).catch(
    () => null,
  );
  const origin = relayBaseUrl(paseo, env);
  return origin && origin + config.publicPath;
}
