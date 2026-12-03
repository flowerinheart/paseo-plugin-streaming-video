import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { messages, languageFor, translate } from "../shared/i18n.mjs";
import { HTML, JS } from "../server/player-assets.mjs";

test("English and Chinese dictionaries have identical, nonempty keys and fallback", () => {
  assert.deepEqual(
    Object.keys(messages.en).sort(),
    Object.keys(messages.zh).sort(),
  );
  for (const values of Object.values(messages))
    for (const value of Object.values(values)) assert.ok(value.trim());
  assert.equal(languageFor("zh-CN"), "zh");
  assert.equal(languageFor("zh-TW"), "zh");
  assert.equal(languageFor("fr-FR"), "en");
  assert.equal(translate("en", "open"), "Play in browser");
  assert.equal(translate("zh", "open"), "在浏览器播放");
  assert.ok(HTML.includes('value="en"'));
  assert.ok(HTML.includes('value="zh"'));
  new vm.Script(JS); // Validate the actually served classic script, including translations.
});

test("embedded player is current and contains both language resources", async () => {
  const source = (
    await readFile(new URL("../public/player.js", import.meta.url), "utf8")
  ).replace(/\r\n/g, "\n");
  assert.ok(JS.endsWith(source));
  assert.ok(JS.includes(messages.en.expiredLink));
  assert.ok(JS.includes(messages.zh.expiredLink));
});

test("preparation errors are localized per caller", async () => {
  const { MediaService } = await import("../server/media-service.mjs");
  const service = new MediaService({});
  service.prepareOne = async () => {
    throw Error("technical details");
  };
  await assert.rejects(service.prepare("unused", "en"), {
    message: messages.en.prepareFailed,
  });
  await assert.rejects(service.prepare("unused", "zh"), {
    message: messages.zh.prepareFailed,
  });
});

test("Paseo SDK resolves panel labels and reacts to app language changes", async () => {
  const { PluginTranslationRuntime, defineTranslations } = await import(
    "../node_modules/@getpaseo/plugin/dist/client/translations.js"
  );
  let locale = "en",
    notify;
  const runtime = new PluginTranslationRuntime({
    getLocale: () => locale,
    subscribe: (listener) => {
      notify = listener;
      return () => {};
    },
  });
  try {
    const definition = defineTranslations({ resources: messages }),
      title = definition.message("panelTitle");
    assert.equal(runtime.resolve(title), "Streaming Video");
    locale = "zh-CN";
    notify();
    assert.equal(runtime.resolve(title), "流式视频");
    assert.equal(runtime.t(definition, "open"), "在浏览器播放");
    locale = "fr-FR";
    notify();
    assert.equal(runtime.resolve(title), "Streaming Video");
  } finally {
    runtime.dispose();
  }
});
