import type { GatewayConfig, TunnelConfig } from "./config.mjs";

export function tunnelArgs(tunnel: TunnelConfig, localPort: number): string[];
export function gatewayArgs(
  gateway: GatewayConfig,
  localPort: number,
  node?: string,
): string[];
export function ensureGatewayKey(
  gateway: GatewayConfig,
): Promise<{ publicKey: string; hasCert: boolean }>;
export function parseQuickTunnelUrl(text: string): string | null;

export class QuickTunnel {
  constructor(
    spec: {
      binaryPath?: string;
      targetUrl: string;
    },
    log?: Pick<Console, "log" | "error">,
  );
  state: "connecting" | "up" | "down" | "missing";
  url: string | null;
  lastError: string;
  start(): void;
  stop(): void;
}

export class Tunnel {
  constructor(
    spec: {
      sshPath: string;
      args: string[];
      label: string;
      env?: Record<string, string>;
    },
    log?: Pick<Console, "log" | "error">,
  );
  state: "connecting" | "up" | "down";
  lastError: string;
  start(): void;
  stop(): void;
}
