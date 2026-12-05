import { loadHybrid } from "../native/hybrid";
import type { RouterLocale } from "../specs/RouterLocale.nitro";
import type { LocaleHost } from "./runtime/locale";

/**
 * The OS per-app language from nitro-router's native module. Without the module, as in an app
 * whose native project was not rebuilt since nitro-router was added, the choice lasts until the
 * app closes.
 */
export function createNativeLocaleHost(): LocaleHost {
  const module = loadHybrid<RouterLocale>("RouterLocale", (error) => {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "nitro-router: the native module is missing, so the locale is not kept. Run nitro-ui prepare.",
        error,
      );
    }
  });
  let chosen: string | undefined;
  return {
    languages: () => module?.languages() ?? (chosen === undefined ? [] : [chosen]),
    setLanguage(locale) {
      chosen = locale;
      module?.setLanguage(locale);
    },
  };
}
