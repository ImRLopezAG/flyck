// Private runtime bridge. Only flyck's runtime entries import these ids.
import { existsSync } from "node:fs";
import { readCatalog } from "../core/catalog-io";
import type { I18nConfig } from "../config";
import { FALLBACK_PREFIX } from "../core/types";
import type { CatalogFile } from "./coordinator";

export const CONFIG_ID = "virtual:flyck/i18n/config";

const CATALOG_PREFIX = "virtual:flyck/i18n/catalog/";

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
 * Projects a catalog file to `{ id: message }`. A target catalog holds its translated,
 * non-obsolete, non-fuzzy records, and the English text of every other active id under
 * `FALLBACK_PREFIX`, so the one loaded catalog is self-sufficient: the runtime formats that
 * English with the source locale and never needs the source catalog as well.
 */
export function renderCatalog(file: CatalogFile, isSource: boolean, source: CatalogFile = file) {
  if (isSource) return `export default ${JSON.stringify(sourceMessages(file))}\n`;

  const english = sourceMessages(source);
  const messages: Record<string, string> = {};

  if (existsSync(file.path))
    for (const [id, record] of Object.entries(readCatalog(file.path, false)!.messages))
      if (!record.obsolete && !record.fuzzy && record.message) messages[id] = record.message;

  for (const [id, message] of Object.entries(english))
    if (!Object.hasOwn(messages, id)) messages[`${FALLBACK_PREFIX}${id}`] = message;

  return `export default ${JSON.stringify(messages)}\n`;
}
