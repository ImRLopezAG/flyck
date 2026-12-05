import { afterEach, describe, expect, test } from "vite-plus/test";
import type { I18nRuntimeConfig } from "../i18n/config";
import { getTranslator, i18nReady, registerI18n, setLocale } from "../i18n/runtime/locale";
import { withI18n } from "./i18n";

const config: I18nRuntimeConfig = {
  locales: ["en", "es"],
  sourceLocale: "en",
  loaders: { en: async () => ({}), es: async () => ({}) },
};

afterEach(() => registerI18n(undefined, { languages: () => [], setLanguage: () => {} }));

describe("withI18n", () => {
  test("registers i18n as the app entry does, starting in the source locale", async () => {
    withI18n(config);
    await i18nReady();
    expect(getTranslator().locale).toBe("en");
    await setLocale("es");
    expect(getTranslator().locale).toBe("es");
  });

  test("starts in the first device language the app ships", async () => {
    withI18n(config, { languages: ["fr-FR", "es-MX"] });
    await i18nReady();
    expect(getTranslator().locale).toBe("es");
  });

  test("removes i18n again, so setLocale reports it is not configured", async () => {
    const restore = withI18n(config);
    restore();
    await expect(setLocale("es")).rejects.toThrow(/needs i18n/);
  });
});
