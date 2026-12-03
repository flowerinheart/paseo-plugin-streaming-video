import type { PluginServerContext } from "@getpaseo/plugin/server";
import { loadConfig, resolvePublicBaseUrl } from "./server/config.mjs";
import { MediaService } from "./server/media-service.mjs";
import {
  QuickTunnel,
  Tunnel,
  ensureGatewayKey,
  gatewayArgs,
  tunnelArgs,
} from "./server/tunnel.mjs";
import { messages, translate } from "./shared/i18n.mjs";
import type { MessageKey } from "./shared/i18n.mjs";
import { prepareVideo, readVideoChunk } from "./shared/video";

type Config = Awaited<ReturnType<typeof loadConfig>>;
type Transport =
  | "vps-gateway"
  | "vps-tunnel"
  | "vps-direct"
  | "quick-tunnel"
  | "lan"
  | "local";

export default function contribute(server: PluginServerContext) {
  let closed = false,
    service: MediaService | undefined,
    tunnel: Tunnel | undefined,
    quickTunnel: QuickTunnel | undefined,
    gatewayProblem: MessageKey | undefined;

  const startGateway = async (gw: NonNullable<Config["gateway"]>, port: number) => {
    if (!gw.host || !gw.serverId) {
      gatewayProblem = "gatewayConfig";
      return;
    }
    const key = await ensureGatewayKey(gw);
    if (!key.hasCert) {
      gatewayProblem = "gatewayCert";
      console.error(
        `[streaming-video] VPS gateway certificate missing. On the CA machine run\n  node gateway/sign.mjs <ca-key> "${key.publicKey}"\nsave the output as ${gw.keyFile}-cert.pub and reload the plugin.`,
      );
      return;
    }
    tunnel = new Tunnel({
      sshPath: gw.sshPath,
      args: gatewayArgs(gw, port),
      label: `${gw.user}@${gw.host} ${gw.socketDir}/${gw.serverId}.sock -> 127.0.0.1:${port}`,
      // Paseo may run plugins under Electron; the ProxyCommand reuses its Node.
      env: { ELECTRON_RUN_AS_NODE: "1" },
    });
    tunnel.start();
  };

  const ready = (async () => {
    const config = await loadConfig();
    service = new MediaService({ ...config });
    await service.start();
    if (closed) {
      service.close();
    } else if (config.effectiveRelayMode === "vps") {
      if (config.gateway) {
        await startGateway(config.gateway, service.port);
      } else if (config.tunnel) {
        tunnel = new Tunnel({
          sshPath: config.tunnel.sshPath,
          args: tunnelArgs(config.tunnel, service.port),
          label: `${config.tunnel.host}:${config.tunnel.remotePort} -> 127.0.0.1:${service.port}`,
        });
        tunnel.start();
      }
    } else if (config.official.quickTunnel) {
      quickTunnel = new QuickTunnel({
        binaryPath: config.official.cloudflaredPath,
        targetUrl: `http://127.0.0.1:${service.port}`,
      });
      quickTunnel.start();
    }
    console.log(
      `[streaming-video] mode=${config.effectiveRelayMode} origin=${service.localBaseUrl}${service.lanBaseUrl ? ` lan=${service.lanBaseUrl}` : ""}`,
    );
    return { config, service };
  })();

  ready.catch((error) =>
    console.error(`[streaming-video] start failed: ${error.message}`),
  );

  // Never hand out a dead tunnel URL; fall back cleanly to LAN/loopback with a clear reason.
  const route = async (
    config: Config,
    svc: MediaService,
  ): Promise<{ base: string | null; transport: Transport; warning?: MessageKey }> => {
    if (config.effectiveRelayMode === "vps") {
      if (config.gateway) {
        if (gatewayProblem)
          return {
            base: null,
            transport: svc.lanBaseUrl ? "lan" : "local",
            warning: gatewayProblem,
          };
        if (tunnel?.state === "down")
          return {
            base: null,
            transport: svc.lanBaseUrl ? "lan" : "local",
            warning: "tunnelDown",
          };
        return { base: config.gateway.publicBaseUrl, transport: "vps-gateway" };
      }
      const base = await resolvePublicBaseUrl(config);
      if (config.tunnel) {
        if (tunnel?.state === "down")
          return {
            base: null,
            transport: svc.lanBaseUrl ? "lan" : "local",
            warning: "tunnelDown",
          };
        return { base, transport: base ? "vps-tunnel" : svc.lanBaseUrl ? "lan" : "local" };
      }
      if (base) return { base, transport: "vps-direct" };
      return {
        base: null,
        transport: svc.lanBaseUrl ? "lan" : "local",
        warning: "vpsConfigMissing",
      };
    }

    // Official Paseo relay mode (zero-config default)
    if (quickTunnel) {
      if (quickTunnel.state === "up" && quickTunnel.url) {
        return { base: quickTunnel.url, transport: "quick-tunnel" };
      }
      const warning: MessageKey =
        quickTunnel.state === "missing"
          ? "quickTunnelMissing"
          : quickTunnel.state === "down"
            ? "quickTunnelDown"
            : "quickTunnelConnecting";
      return {
        base: null,
        transport: svc.lanBaseUrl ? "lan" : "local",
        warning,
      };
    }

    if (svc.lanBaseUrl) return { base: null, transport: "lan" };
    return { base: null, transport: "local", warning: "localOnly" };
  };

  server.handle(prepareVideo, async ({ path, language }) => {
    let started;
    try {
      started = await ready;
    } catch (error) {
      const code = (error as { code?: string }).code;
      throw new Error(
        translate(
          language,
          code && code in messages.en ? (code as MessageKey) : "prepareFailed",
        ),
      );
    }
    const { base, transport, warning } = await route(
      started.config,
      started.service,
    );
    started.service.config.publicBaseUrl = base;
    const result = await started.service.prepare(path, language);
    const shown =
      warning === "localOnly" && (result.lanUrl || result.tailscaleUrl)
        ? undefined
        : warning;
    return {
      ...result,
      relayMode: started.config.effectiveRelayMode as "official" | "vps",
      transport,
      warning: shown && translate(language, shown),
    };
  });

  server.handle(
    readVideoChunk,
    async ({ assetId, relayToken, offset, length, language }) => {
      const started = await ready;
      return started.service.readChunk(
        assetId,
        relayToken,
        offset,
        length,
        language,
      );
    },
  );

  return () => {
    closed = true;
    tunnel?.stop();
    quickTunnel?.stop();
    service?.close();
  };
}
