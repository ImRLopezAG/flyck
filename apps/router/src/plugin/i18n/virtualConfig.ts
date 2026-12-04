// Private runtime bridge. Only nitro-router's runtime entries import these ids.
import { existsSync } from "node:fs";
import { readCatalog } from "../../i18n/core/catalog-io";
import type { I18nConfig } from "../../i18n/config";
import type { CatalogFile } from "./coordinator";

export const CONFIG_ID = "virtual:nitro-router/i18n/config";

const CATALOG_PREFIX = "virtual:nitro-router/i18n/catalog/";

export const resolvedId = (id: string) => `\0${id}`;

export const catalogId = (locale: string) => `${CATALOG_PREFIX}${locale}`;

/** Locales plus one catalog import per locale; no tooling options and no messages. */
export function renderConfig(options: I18nConfig) {
  const loaders = options.locales.map(
    (locale) =>
      `${JSON.stringify(locale)}: () => import(${JSON.stringify(catalogId(locale))}).then((module) => module.default)`,
  );

  return `export default {
  locales: ${JSON.stringify(options.locales)},
  sourceLocale: ${JSON.stringify(options.sourceLocale)},
  loaders: { ${loaders.join(", ")} },
}
`;
}

function sourceMessages(file: CatalogFile) {
  const messages: Record<string, string> = {};

  if (existsSync(file.path))
    for (const [id, record] of Object.entries(readCatalog(file.path, true)!.messages))
      if (record.state === "active") messages[id] = record.message;

  return messages;
}

/**
 * Projects a catalog file to `{ id: message }`: active English records, and translated
 * non-obsolete targets laid over the English records. Untranslated ids keep their English
 * text, so the one loaded catalog is self-sufficient and the runtime never needs the source
 * catalog as well.
 */
export function renderCatalog(file: CatalogFile, isSource: boolean, source: CatalogFile = file) {
  if (isSource) return `export default ${JSON.stringify(sourceMessages(file))}\n`;

  const messages = sourceMessages(source);

  if (existsSync(file.path))
    for (const [id, record] of Object.entries(readCatalog(file.path, false)!.messages))
      if (!record.obsolete && !record.fuzzy && record.message) messages[id] = record.message;

  return `export default ${JSON.stringify(messages)}\n`;
}
