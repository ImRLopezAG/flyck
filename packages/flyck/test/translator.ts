import { extensionRegistry } from "../src/extensions/registry";
import type { SourceTranslator } from "../src/router/translator";

const format = (message: string, values: Record<string, unknown> = {}) =>
  message.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));

/**
 * What an i18n package contributes, reduced to a lookup table: `getTranslator` and `useT` translate
 * from `messages[locale]` and fill `{name}` arguments. Returns the locale switch and the removal.
 */
export function provideTestTranslator(messages: Record<string, Record<string, string>>, locale: string) {
  let current = locale;
  const translator = (): SourceTranslator =>
    Object.assign(
      (message: string, values?: Record<string, unknown>) => format(messages[current]?.[message] ?? message, values),
      {
        id: (id: string) => id,
        locale: current,
        setLocale: async (next: string) => {
          current = next;
        },
      },
    );
  const remove = extensionRegistry.define({
    name: "test:i18n",
    services: { getTranslator: translator, useT: translator },
  });
  return {
    setLocale(next: string) {
      current = next;
    },
    remove,
  };
}
