import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const prepareVideo = defineRpc({
  name: "streaming-video.prepare",
  input: z.object({
    path: z.string().max(4096),
    language: z.enum(["en", "zh"]).default("en"),
  }),
  output: z.object({
    assetId: z.string(),
    relayToken: z.string(),
    name: z.string(),
    kind: z.enum(["video", "audio"]).default("video"),
    contentType: z.string().default("video/mp4"),
    url: z.string(),
    duration: z.number(),
    size: z.number(),
    lanUrl: z.string().optional(),
    tailscaleUrl: z.string().optional(),
    relayMode: z.enum(["official", "vps"]).default("official"),
    transport: z
      .enum([
        "vps-gateway",
        "vps-tunnel",
        "vps-direct",
        "quick-tunnel",
        "lan",
        "local",
      ])
      .default("local"),
    relayPlayable: z.boolean().default(true),
    warning: z.string().optional(),
  }),
});

export const readVideoChunk = defineRpc({
  name: "streaming-video.chunk",
  input: z.object({
    assetId: z.string().max(128),
    relayToken: z.string().max(128),
    offset: z.number().int().min(0).default(0),
    length: z.number().int().min(1).max(512 * 1024).default(262144),
    language: z.enum(["en", "zh"]).default("en"),
  }),
  output: z.object({
    dataBase64: z.string(),
    offset: z.number(),
    length: z.number(),
    size: z.number(),
    contentType: z.string(),
    name: z.string(),
    done: z.boolean(),
  }),
});
