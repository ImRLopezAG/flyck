import { extensionRegistry } from "flyck/kit";
import { describe, expect, test } from "vite-plus/test";
import type { Translator } from "./runtime/locale";
import { messageId } from "./core/identity";
import { resetCatalogs } from "./runtime/catalog";
import { i18nReady, registerI18n, setLocale } from "./runtime/locale";
import "./register";

describe("@flyck/i18n/register", () => {
  test("gives flyck the translator its screens, tabs and dialogs read, in the locale shown now", async () => {
    registerI18n(
      {
        locales: ["en", "es"],
        sourceLocale: "en",
        loaders: {
          en: async () => ({}),
          es: async () => ({ [messageId({ message: "Discard changes?" })]: "¿Descartar los cambios?" }),
        },
      },
      { languages: () => ["en"], setLanguage: () => {} },
    );
    await extensionRegistry.service<() => Promise<void>>("i18nReady")!();
    const translator = () => extensionRegistry.service<() => Translator>("getTranslator")!();
    expect(translator()("Discard changes?")).toBe("Discard changes?");
    await setLocale("es" as never);
    await i18nReady();
    expect(translator()("Discard changes?")).toBe("¿Descartar los cambios?");
    expect(translator().locale).toBe("es");
    registerI18n(undefined, { languages: () => [], setLanguage: () => {} });
    resetCatalogs();
  });
});
