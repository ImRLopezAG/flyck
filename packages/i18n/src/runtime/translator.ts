import { createTranslator, type TranslationValues } from "use-intl/core";
import { messageId } from "../core/identity";
import { COMPILED_ID_OPTION, FALLBACK_PREFIX } from "../core/types";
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

/** Source-locale translators for uncompiled messages, by locale and message; shared by every translator. */
const fallbacks = new Map<string, Map<string, IntlTranslator>>();
/** Digests of source messages; hashing each call in development is costly. */
const ids = new Map<string, string>();
/** Missing ids already reported, by locale. */
const warned = new Set<string>();

function fallbackFor(locale: string, message: string): IntlTranslator {
  let byMessage = fallbacks.get(locale);
  if (byMessage === undefined) fallbacks.set(locale, (byMessage = new Map()));
  let translator = byMessage.get(message);
  if (translator === undefined) {
    translator = createTranslator({
      locale,
      messages: { fallback: message },
      getMessageFallback: () => message,
    });
    byMessage.set(message, translator);
  }
  return translator;
}

function cachedId(message: string, id: string | undefined): string {
  const key = id === undefined ? `m:${message}` : `i:${id}`;
  let digest = ids.get(key);
  if (digest === undefined) ids.set(key, (digest = messageId({ message, id })));
  return digest;
}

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
    fallbackFor(config.sourceLocale, message)("fallback", values);

  const sourceCall: T = (message, values, options: TranslationOptions & { [COMPILED_ID_OPTION]?: string } = {}) => {
    const id = options[COMPILED_ID_OPTION] ?? cachedId(message, options.id);

    if (Object.hasOwn(messages, id)) return intl(id, values);

    if (
      typeof __DEV__ !== "undefined" &&
      __DEV__ &&
      locale !== config.sourceLocale &&
      !warned.has(`${locale}\0${id}`)
    ) {
      warned.add(`${locale}\0${id}`);
      console.warn(`[@flyck/i18n] Missing ${locale} message: ${id}`);
    }

    // The fallback is formatted by use-intl too, so ICU is never displayed raw.
    return formatFallback(messages[`${FALLBACK_PREFIX}${id}`] ?? message, values);
  };

  // The generated production call uses a separate entry so an English literal
  // that happens to equal a catalog key cannot be mistaken for compiled input.
  return Object.assign(sourceCall, {
    id: (id: string, values?: TranslationValues) => {
      if (Object.hasOwn(messages, id)) return intl(id, values);
      // The catalog's English for an untranslated id, formatted with the source locale's rules.
      const message = messages[`${FALLBACK_PREFIX}${id}`] ?? id;

      return formatFallback(message, values);
    },
  });
}
