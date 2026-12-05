import type { I18nRuntimeConfig } from "../i18n/config";
import { registerI18n, type LocaleHost } from "../i18n/runtime/locale";

export interface WithI18nOptions {
  /**
   * The languages the device reports, first choice first, as BCP 47 tags. The start-up locale is
   * the first one the app ships, else the source locale. None by default.
   */
  languages?: string[];
}

/**
 * Sets the app's i18n up in a test the way the app entry does from app.json's
 * `nitro-router/plugin/i18n` entry, so `useT`, `setLocale` and translated screen options work.
 * Pass the config from `virtual:nitro-router/i18n/config`, declaring that module's default export
 * as an `I18nRuntimeConfig` for TypeScript. The device language stays untouched:
 * `setLocale` records the choice in memory only. Returns a function that removes i18n again.
 */
export function withI18n(config: I18nRuntimeConfig, options: WithI18nOptions = {}): () => void {
  let languages = [...(options.languages ?? [])];
  const host: LocaleHost = {
    languages: () => languages,
    setLanguage(locale) {
      languages = [locale];
    },
  };
  registerI18n(config, host);
  return () => registerI18n(undefined, host);
}
