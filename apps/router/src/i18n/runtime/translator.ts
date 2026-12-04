import { createTranslator, type TranslationValues } from "use-intl/core";
import { messageId } from "../core/identity";
import { COMPILED_ID_OPTION } from "../core/types";
import type { CatalogMessages, I18nRuntimeConfig } from "../config";

declare const __DEV__: boolean | undefined;

export interface TranslationOptions {
  readonly id?: string;
  readonly description?: string;
}

export type T = (message: string, values?: TranslationValues, options?: TranslationOptions) => string;

/** use-intl reports formatting errors via onError, then renders this instead of the digest key. */
export function sourceMessageFallback(messages: CatalogMessages) {
  return ({ key }: { key: string }) => messages[key] ?? key;
}

type IntlTranslator = ReturnType<typeof createTranslator<Record<string, string>>>;

/** Internal compiler options are accepted here, but absent from the public callable. */
export function createSourceTranslator(
  locale: string,
  config: Pick<I18nRuntimeConfig, "sourceLocale">,
  messages: CatalogMessages,
  translate?: IntlTranslator,
) {
  const intl =
    translate ??
    createTranslator({
      locale,
      messages,
      getMessageFallback: sourceMessageFallback(messages),
    });

  const formatFallback = (message: string, values?: TranslationValues) =>
    createTranslator({
      locale: config.sourceLocale,
      messages: { fallback: message },
      getMessageFallback: () => message,
    })("fallback", values);

  const sourceCall: T = (message, values, options: TranslationOptions & { [COMPILED_ID_OPTION]?: string } = {}) => {
    const id = options[COMPILED_ID_OPTION] ?? messageId({ message, id: options.id });

    if (Object.hasOwn(messages, id)) return intl(id, values);

    if (typeof __DEV__ !== "undefined" && __DEV__ && locale !== config.sourceLocale)
      console.warn(`[nitro-router/i18n] Missing ${locale} message: ${id}`);

    // The fallback is formatted by use-intl too, so ICU is never displayed raw.
    return formatFallback(message, values);
  };

  // The generated production call uses a separate entry so an English literal
  // that happens to equal a catalog key cannot be mistaken for compiled input.
  return Object.assign(sourceCall, {
    id: (id: string, values?: TranslationValues) => {
      if (Object.hasOwn(messages, id)) return intl(id, values);
      const message = messages[id] ?? id;

      return formatFallback(message, values);
    },
  });
}
