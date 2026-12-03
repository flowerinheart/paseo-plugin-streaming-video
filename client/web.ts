import { Linking, Platform } from "react-native";

declare const window: {
  open(url: string, target: string, features: string): unknown;
  atob(data: string): string;
};

declare const URL: {
  createObjectURL(blob: unknown): string;
  revokeObjectURL(url: string): void;
};

declare const Blob: {
  new (parts: Uint8Array[], options?: { type?: string }): unknown;
};

export const isWeb = Platform.OS === "web";

export async function openExternal(url: string) {
  if (Platform.OS === "web") {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  await Linking.openURL(url);
}

export function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = window.atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function openBlobMedia(chunks: Uint8Array[], contentType: string): string {
  const blob = new Blob(chunks, { type: contentType });
  const objectUrl = URL.createObjectURL(blob);
  window.open(objectUrl, "_blank", "noopener,noreferrer");
  setTimeout(() => {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      // Ignore cleanup errors after the browser tab owns the resource.
    }
  }, 10 * 60 * 1000);
  return objectUrl;
}
