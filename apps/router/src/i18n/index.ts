// The translation runtime. Messages are English literals; production builds rewrite each
// extracted call to `t.id("<id>")` through nitro-router/plugin/i18n.
// Plural rules and relative time for the app's locales, where Hermes lacks them.
import "virtual:nitro-router/i18n/intl";
export type { CatalogMessages, I18nConfig, I18nRuntimeConfig } from "./config";
export { defineI18nConfig } from "./config";
export { messageId } from "./core/identity";
export { loadCatalog } from "./runtime/catalog";
export { createSourceTranslator, type T, type TranslationOptions } from "./runtime/translator";
export { setLocale, type Locale, type Translator } from "./runtime/locale";
export { useLocale, useT } from "./react";
