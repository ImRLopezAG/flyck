import { defineExtension } from "flyck/kit";
import type { I18nRuntimeConfig } from "./config";
import { getTranslator, i18nReady, registerI18n } from "./runtime/locale";
import { createNativeLocaleHost } from "./native";
import { useT } from "./react";

let configured: I18nRuntimeConfig | undefined;

/**
 * Hands over the config `@flyck/i18n/plugin` serves. The app's entry calls it before the router
 * is created, and the locale starts loading when flyck's entry bootstraps its extensions.
 */
export function configureI18n(config: I18nRuntimeConfig): void {
  configured = config;
}

defineExtension({
  name: "@flyck/i18n",
  registerKeys: ["locales", "translator"],
  services: { getTranslator, useT, i18nReady },
  bootstrap() {
    if (configured !== undefined) registerI18n(configured, createNativeLocaleHost());
  },
});
