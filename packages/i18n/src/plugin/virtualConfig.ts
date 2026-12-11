// Private runtime bridge. Only flyck's runtime entries import these ids.
import { existsSync, statSync } from "node:fs";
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

// The source catalog's messages by path, reused while its mtime and size are unchanged: every
// locale's module reads it.
const sourceCache = new Map<string, { stamp: string; messages: Record<string, string> }>();

function sourceMessages(file: CatalogFile) {
  // Until extraction writes the template, an app's old `<sourceLocale>.po` still serves.
  const path = existsSync(file.path) || file.legacyPath === undefined ? file.path : file.legacyPath;

  if (!existsSync(path)) {
    sourceCache.delete(path);
    return {};
  }
  const stat = statSync(path);
  const stamp = `${stat.mtimeMs}:${stat.size}`;
  const cached = sourceCache.get(path);

  if (cached?.stamp === stamp) return cached.messages;
  const messages: Record<string, string> = {};

  for (const [id, record] of Object.entries(readCatalog(path, true)!.messages))
    if (record.state === "active") messages[id] = record.message;
  sourceCache.set(path, { stamp, messages });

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
