import type { CatalogMessages } from "../config";
import { messageId } from "../core/identity";

/**
 * Translations of the texts nitro-router shows itself, such as the leave dialog, by language.
 * An app's own catalog wins over them, so an app can reword any of them.
 */
const BUILT_IN: Record<string, Record<string, string>> = {
  es: {
    "Discard changes?": "¿Descartar los cambios?",
    "Your changes will be lost.": "Se perderán los cambios.",
    "Keep editing": "Seguir editando",
    Discard: "Descartar",
  },
};

const compiled = new Map<string, CatalogMessages>();

/** The router's own messages for `locale`, keyed as the app's catalogs are; empty for other languages. */
export function builtInMessages(locale: string): CatalogMessages {
  const language = locale.split(/[-_]/)[0]!.toLowerCase();
  let messages = compiled.get(language);
  if (messages === undefined) {
    const source = BUILT_IN[language] ?? {};
    messages = Object.fromEntries(Object.entries(source).map(([message, text]) => [messageId({ message }), text]));
    compiled.set(language, messages);
  }
  return messages;
}
