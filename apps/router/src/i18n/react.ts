import { useSyncExternalStore } from "react";
import { getTranslator, setLocale, subscribeLocale, type Locale, type Translator } from "./runtime/locale";

/**
 * The translator for the locale the app shows, re-rendering when it changes. Write English:
 * `t('Hello {name}', { name })`. Production builds rewrite each call to its catalog id.
 */
export function useT(): Translator {
  return useSyncExternalStore(subscribeLocale, getTranslator, getTranslator);
}

/** The locale the app shows, and `setLocale` to switch it in place and write the OS per-app language. */
export function useLocale(): { locale: Locale; setLocale: (next: Locale) => Promise<void> } {
  return { locale: useT().locale, setLocale };
}
