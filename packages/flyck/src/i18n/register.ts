import { defineExtension } from "../extensions";
import { getTranslator, i18nReady, registerI18n } from "./runtime/locale";
import { createNativeLocaleHost } from "./native";
import { useT } from "./react";

defineExtension({
  name: "@flyck/i18n",
  registerKeys: ["locales"],
  services: { getTranslator, useT, i18nReady },
  bootstrap({ i18n }) {
    if (i18n !== undefined) registerI18n(i18n, createNativeLocaleHost());
  },
});
