import { afterEach, describe, expect, test } from "vite-plus/test";
import type { I18nRuntimeConfig } from "../config";
import { FALLBACK_PREFIX } from "../core/types";
import { messageId } from "../core/identity";
import { resetCatalogs } from "./catalog";
import {
  getTranslator,
  i18nReady,
  matchLocale,
  registerI18n,
  setLocale,
  subscribeLocale,
  type LocaleHost,
} from "./locale";

const NOTES = messageId({ message: "Notes" });
const HELLO = messageId({ message: "Hello {name}" });

function fakeHost(languages: string[] = []) {
  const written: string[] = [];
  const host: LocaleHost = {
    languages: () => [...written.slice(-1), ...languages],
    setLanguage: (locale) => void written.push(locale),
  };
  return { host, written };
}

function config(loads: string[] = []): I18nRuntimeConfig {
  return {
    locales: ["en", "es"],
    sourceLocale: "en",
    loaders: {
      en: async () => {
        loads.push("en");
        return { [NOTES]: "Notes", [HELLO]: "Hello {name}" };
      },
      es: async () => {
        loads.push("es");
        return { [NOTES]: "Notas", [HELLO]: "Hola {name}" };
      },
    },
  };
}

afterEach(() => {
  registerI18n(undefined, fakeHost().host);
  resetCatalogs();
});

describe("locale", () => {
  test("start-up picks the OS per-app language and loads its catalog", async () => {
    const loads: string[] = [];
    registerI18n(config(loads), fakeHost(["es-MX", "en-US"]).host);
    await i18nReady();
    expect(loads).toEqual(["es"]);
    expect(getTranslator().locale).toBe("es");
    expect(getTranslator()("Notes")).toBe("Notas");
    expect(getTranslator()("Hello {name}", { name: "Ana" })).toBe("Hola Ana");
  });

  test("an OS language the app does not ship falls back to the source locale", async () => {
    registerI18n(config(), fakeHost(["fr-FR"]).host);
    await i18nReady();
    expect(getTranslator().locale).toBe("en");
  });

  test("setLocale loads the catalog, writes the OS per-app language and notifies subscribers", async () => {
    const { host, written } = fakeHost(["en-US"]);
    registerI18n(config(), host);
    await i18nReady();
    const seen: string[] = [];
    const unsubscribe = subscribeLocale(() => seen.push(getTranslator().locale));
    await getTranslator().setLocale("es");
    expect(written).toEqual(["es"]);
    expect(seen).toEqual(["es"]);
    expect(getTranslator()("Notes")).toBe("Notas");
    expect(getTranslator().id(NOTES)).toBe("Notas");
    unsubscribe();
  });

  test("the latest of two overlapping setLocale calls wins", async () => {
    registerI18n(config(), fakeHost(["en"]).host);
    await i18nReady();
    const first = setLocale("es");
    const second = setLocale("en");
    await Promise.all([first, second]);
    expect(getTranslator().locale).toBe("en");
  });

  test("a locale outside the configured list is refused", async () => {
    registerI18n(config(), fakeHost().host);
    await i18nReady();
    await expect(setLocale("fr" as never)).rejects.toThrow('"fr" is not one of the configured locales');
  });

  test("without i18n configured, t renders the formatted source and setLocale explains", async () => {
    expect(getTranslator()("Hello {name}", { name: "Ana" })).toBe("Hello Ana");
    await expect(setLocale("es" as never)).rejects.toThrow("@flyck/i18n/plugin");
  });

  test("a failed start-up catalog load is retried on the next use", async () => {
    let fail = true;
    const base = config();
    const flaky = {
      ...base,
      loaders: {
        ...base.loaders,
        es: async () => {
          if (fail) throw new Error("offline");
          return base.loaders.es!();
        },
      },
    };
    registerI18n(flaky, fakeHost(["es"]).host);
    await expect(i18nReady()).rejects.toThrow("offline");
    expect(getTranslator()("Notes")).toBe("Notes");
    // That use retried while still offline; it failed again.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fail = false;
    let changed = 0;
    const stop = subscribeLocale(() => changed++);
    getTranslator();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    stop();
    expect(changed).toBe(1);
    expect(getTranslator()("Notes")).toBe("Notas");
  });

  test("flyck's own translations win over a catalog's English fallback", async () => {
    const discard = messageId({ message: "Discard" });
    registerI18n(
      {
        ...config(),
        loaders: { ...config().loaders, es: async () => ({ [`${FALLBACK_PREFIX}${discard}`]: "Discard" }) },
      },
      fakeHost(["es"]).host,
    );
    await i18nReady();
    expect(getTranslator().id(discard)).toBe("Descartar");
  });

  test("matchLocale prefers an exact tag, then the language", () => {
    expect(matchLocale(["pt-BR"], ["pt", "pt-BR"])).toBe("pt-BR");
    expect(matchLocale(["es-419"], ["en", "es"])).toBe("es");
    expect(matchLocale(["de"], ["en", "es"])).toBeUndefined();
    expect(matchLocale(["pt-PT"], ["en", "pt-BR"])).toBe("pt-BR");
    expect(matchLocale(["en-GB"], ["en-US", "es"])).toBe("en-US");
    expect(matchLocale(["zh-Hant-TW"], ["zh-Hans", "zh-Hant"])).toBe("zh-Hant");
    expect(matchLocale(["en_GB"], ["es", "en"])).toBe("en");
  });

  test("the router's own dialog texts are translated, and the app's catalog wins over them", async () => {
    registerI18n(config(), fakeHost(["es-MX"]).host);
    await i18nReady();
    const t = getTranslator();
    expect(t("Discard changes?")).toBe("¿Descartar los cambios?");
    expect(t("Your changes will be lost.")).toBe("Se perderán los cambios.");
    expect(t("Keep editing")).toBe("Seguir editando");
    expect(t("Discard")).toBe("Descartar");

    resetCatalogs();
    const own: I18nRuntimeConfig = {
      ...config(),
      loaders: { ...config().loaders, es: async () => ({ [messageId({ message: "Discard" })]: "Desechar" }) },
    };
    registerI18n(own, fakeHost(["es"]).host);
    await i18nReady();
    expect(getTranslator()("Discard")).toBe("Desechar");
    expect(getTranslator()("Keep editing")).toBe("Seguir editando");
  });
});
