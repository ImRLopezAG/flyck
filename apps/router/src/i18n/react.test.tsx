import { act, createElement } from "react";
import { afterEach, expect, test } from "vite-plus/test";
import { mountInert } from "../../test/inertRenderer";
import { messageId } from "./core/identity";
import { resetCatalogs } from "./runtime/catalog";
import { i18nReady, registerI18n } from "./runtime/locale";
import { useLocale, useT } from "./react";

const NOTES = messageId({ message: "Notes" });
const host = { languages: () => ["en"], setLanguage: () => {} };

afterEach(() => {
  registerI18n(undefined, host);
  resetCatalogs();
});

test("useT() and useLocale() re-render in the new locale after setLocale", async () => {
  registerI18n(
    {
      locales: ["en", "es"],
      sourceLocale: "en",
      loaders: { en: async () => ({ [NOTES]: "Notes" }), es: async () => ({ [NOTES]: "Notas" }) },
    },
    host,
  );
  await i18nReady();
  const seen: string[] = [];
  let switchTo: ((next: "es") => Promise<void>) | undefined;
  function Screen() {
    const t = useT();
    const { locale, setLocale } = useLocale();
    switchTo = setLocale;
    seen.push(`${locale}:${t("Notes")}`);
    return null;
  }
  const unmount = await mountInert(createElement(Screen));
  await act(async () => {
    await switchTo!("es");
  });
  expect(seen.at(0)).toBe("en:Notes");
  expect(seen.at(-1)).toBe("es:Notas");
  await unmount();
});
