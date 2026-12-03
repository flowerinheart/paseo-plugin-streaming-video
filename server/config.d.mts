export type RelayMode = "auto" | "official" | "vps";
export type EffectiveRelayMode = "official" | "vps";

export interface TunnelConfig {
  host: string;
  user?: string;
  port?: number;
  remotePort: number;
  sshPath: string;
  args?: string[];
}

export interface GatewayConfig {
  host: string | null;
  user: string;
  port: number;
  socketDir: string;
  serverId: string | null;
  sshPath: string;
  keyFile: string;
  knownHosts: string;
  proxy: string | null;
  node?: string;
  args?: string[];
  publicBaseUrl: string | null;
}

export interface OfficialRelayConfig {
  quickTunnel: boolean;
  cloudflaredPath: string;
  maxRelayBytes: number;
}

export interface StreamingVideoConfig {
  home: string;
  configPath: string;
  relayMode: RelayMode;
  effectiveRelayMode: EffectiveRelayMode;
  port?: number;
  lan: boolean;
  gateway: GatewayConfig | null;
  publicBaseUrl: string | null;
  publicPath: string;
  localBaseUrl: string | null;
  allowedRoots: string[];
  cacheDir: string;
  cacheBudget: number;
  ffmpegPath: string;
  ffprobePath: string;
  diagnosticsPath?: string;
  tunnel: TunnelConfig | null;
  official: OfficialRelayConfig;
}

export const HOSTED_RELAY: string;
export const DEFAULT_PORT: number;
export const DEFAULT_MAX_RELAY_BYTES: number;
export function paseoHome(env?: Record<string, string | undefined>): string;
export function relayBaseUrl(
  paseoConfig: unknown,
  env?: Record<string, string | undefined>,
): string | null;
export function readServerId(home: string): Promise<string | null>;
export function loadConfig(
  env?: Record<string, string | undefined>,
): Promise<StreamingVideoConfig>;
export function resolvePublicBaseUrl(
  config: StreamingVideoConfig,
  env?: Record<string, string | undefined>,
): Promise<string | null>;
