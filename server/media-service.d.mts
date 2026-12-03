export function lanAddress(interfaces?: unknown): string | null;
export function tailscaleAddress(interfaces?: unknown): string | null;
export class MediaService {
  constructor(config: any);
  config: any;
  port: number;
  localBaseUrl: string;
  lanBaseUrl: string | null;
  tailscaleBaseUrl: string | null;
  start(): Promise<MediaService>;
  prepare(
    path: string,
    language?: string,
  ): Promise<{
    assetId: string;
    relayToken: string;
    name: string;
    kind: "video" | "audio";
    contentType: string;
    url: string;
    lanUrl?: string;
    tailscaleUrl?: string;
    duration: number;
    size: number;
    relayPlayable: boolean;
  }>;
  readChunk(
    assetId: string,
    relayToken: string,
    offset?: number,
    length?: number,
    language?: string,
  ): Promise<{
    dataBase64: string;
    offset: number;
    length: number;
    size: number;
    contentType: string;
    name: string;
    done: boolean;
  }>;
  close(): void;
}
