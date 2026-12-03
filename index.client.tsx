import type {
  PluginClientContext,
  PluginFilePanelProps,
} from "@getpaseo/plugin/client";
import {
  useRpc,
  defineTranslations,
  useTranslation,
} from "@getpaseo/plugin/client";
import { copyText } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { View, Text, Pressable } from "react-native";
import { prepareVideo, readVideoChunk } from "./shared/video";
import {
  decodeBase64ToBytes,
  isWeb,
  openBlobMedia,
  openExternal,
} from "./client/web";
import { messages, languageFor } from "./shared/i18n.mjs";
import type { MessageKey } from "./shared/i18n.mjs";

const translations = defineTranslations({ resources: messages });
const RELAY_CHUNK_SIZE = 256 * 1024;

function VideoPanel({ file, theme }: PluginFilePanelProps) {
  const prepare = useRpc(prepareVideo);
  const fetchChunk = useRpc(readVideoChunk);
  const { locale, t } = useTranslation(translations);
  const language = languageFor(locale);
  const playback = useQuery({
    queryKey: ["streaming-video", "playback-link", file.path, language],
    queryFn: () => prepare({ path: file.path, language }),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    // Refresh before the server's five-minute grant lifetime expires.
    refetchInterval: 4 * 60 * 1000,
    refetchIntervalInBackground: false,
  });
  const [message, setMessage] = useState<string>("");
  const [relayProgress, setRelayProgress] = useState<number | null>(null);

  const text = { color: theme.colors.foreground },
    muted = { color: theme.colors.foreground, opacity: 0.72, fontSize: 13 },
    button = {
      padding: 12,
      backgroundColor: "#15803d",
      minHeight: 48,
      alignItems: "center" as const,
      justifyContent: "center" as const,
      borderRadius: 8,
      marginVertical: 4,
    };

  const playViaRelay = async () => {
    const data = playback.data;
    if (!data) return;
    if (!data.relayPlayable) {
      setMessage(t("relayTooLarge"));
      return;
    }
    setMessage("");
    setRelayProgress(0);
    try {
      const parts: Uint8Array[] = [];
      let offset = 0;
      let done = false;
      while (!done) {
        const res = await fetchChunk({
          assetId: data.assetId,
          relayToken: data.relayToken,
          offset,
          length: RELAY_CHUNK_SIZE,
          language,
        });
        if (res.length > 0) {
          parts.push(decodeBase64ToBytes(res.dataBase64));
          offset += res.length;
        }
        done = res.done || res.length === 0;
        const pct = res.size > 0 ? Math.min(100, Math.round((offset / res.size) * 100)) : 100;
        setRelayProgress(pct);
      }
      openBlobMedia(parts, data.contentType);
      setRelayProgress(null);
    } catch (err) {
      setRelayProgress(null);
      setMessage(err instanceof Error ? err.message : t("relayPlayFailed"));
    }
  };

  return (
    <View style={{ padding: 16, gap: 10 }}>
      <Text style={{ ...text, fontWeight: "600" }}>{file.name}</Text>
      <Text style={text}>{t("hint")}</Text>
      {playback.isPending && <Text style={text}>{t("preparing")}</Text>}
      {playback.error && (
        <>
          <Text style={text}>{playback.error.message}</Text>
          <Pressable
            accessibilityRole="button"
            style={button}
            disabled={playback.isFetching}
            onPress={() => void playback.refetch()}
          >
            <Text style={{ color: "#ffffff", fontWeight: "600" }}>
              {t(playback.isFetching ? "retrying" : "retry")}
            </Text>
          </Pressable>
        </>
      )}
      {playback.data && !playback.error && (
        <>
          <Text style={muted}>
            {t(
              playback.data.relayMode === "vps" ? "modeVps" : "modeOfficial",
            )}
          </Text>
          {playback.data.warning && (
            <Text style={{ color: "#b45309" }}>{playback.data.warning}</Text>
          )}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("open")}
            style={button}
            onPress={() => {
              openExternal(playback.data!.url).catch(() =>
                setMessage(t("openFailed")),
              );
            }}
          >
            <Text style={{ color: "#ffffff", fontWeight: "600" }}>
              {t("open")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={button}
            onPress={() => {
              copyText(playback.data!.url)
                .then(() => setMessage(t("copied")))
                .catch(() => setMessage(t("copyFailed")));
            }}
          >
            <Text style={{ color: "#ffffff", fontWeight: "600" }}>
              {t("copy")}
            </Text>
          </Pressable>
          {playback.data.lanUrl && (
            <>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={t("openLan")}
                style={{ ...button, backgroundColor: "#1d4ed8" }}
                onPress={() => {
                  openExternal(playback.data!.lanUrl!).catch(() =>
                    setMessage(t("openFailed")),
                  );
                }}
              >
                <Text style={{ color: "#ffffff", fontWeight: "600" }}>
                  {t("openLan")}
                </Text>
              </Pressable>
              <Text style={muted}>{t("lanHint")}</Text>
            </>
          )}
          {playback.data.tailscaleUrl && (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t("openTailscale")}
              style={{ ...button, backgroundColor: "#0f766e" }}
              onPress={() => {
                openExternal(playback.data!.tailscaleUrl!).catch(() =>
                  setMessage(t("openFailed")),
                );
              }}
            >
              <Text style={{ color: "#ffffff", fontWeight: "600" }}>
                {t("openTailscale")}
              </Text>
            </Pressable>
          )}
          {isWeb &&
            playback.data.relayMode === "official" &&
            playback.data.transport !== "quick-tunnel" && (
              <Pressable
                accessibilityRole="button"
                disabled={relayProgress !== null}
                style={{ ...button, backgroundColor: "#6d28d9" }}
                onPress={() => void playViaRelay()}
              >
                <Text style={{ color: "#ffffff", fontWeight: "600" }}>
                  {relayProgress !== null
                    ? `${t("loadingRelay")} ${relayProgress}%`
                    : t("playRelay")}
                </Text>
              </Pressable>
            )}
        </>
      )}
      <Text style={text}>{message}</Text>
    </View>
  );
}

export default function contribute(client: PluginClientContext) {
  client.addFilePanel({
    id: "streaming-video",
    title: translations.message("panelTitle"),
    icon: "Film",
    files: { extensions: ["mp4", "mp3"] },
    Component: VideoPanel,
  });
  return () => {};
}
