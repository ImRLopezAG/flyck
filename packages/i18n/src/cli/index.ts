import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  applySplash,
  provideUsageStringTranslations,
  type CliCommand,
  type CliModule,
  type SetupStep,
} from "flyck/cli-kit";
import { readCatalog } from "../core/catalog-io";
import { messageId } from "../core/identity";
import { readI18nEntry } from "../plugin/entry";
import { runI18n } from "./i18n";
import { planLocales } from "./locales";

/** The locale's finished translation of `source` from its catalog, or undefined. */
function translation(root: string, catalogsDir: string, locale: string, source: string): string | undefined {
  const catalogPath = resolve(root, catalogsDir, `${locale}.po`);
  if (!existsSync(catalogPath)) return undefined;
  const record = readCatalog(catalogPath, false)?.messages[messageId({ message: source })];
  return record !== undefined && !record.fuzzy && !record.obsolete && record.message !== ""
    ? record.message
    : undefined;
}

// `flyck setup` writes Face ID and permission usage strings in each translated locale.
provideUsageStringTranslations((root) => {
  const i18n = readI18nEntry(root);
  if (i18n === undefined) return undefined;
  return {
    locales: i18n.locales.filter((locale) => locale !== i18n.sourceLocale),
    translate: (locale, source) => translation(root, i18n.catalogsDir, locale, source),
  };
});

// `@flyck/i18n`'s CLI contributions, which flyck finds through this package's `flyck` field.

/** Android's and iOS's lists of the app's languages, from app.json's locales. */
export const setup: readonly SetupStep[] = [
  { name: "locales", run: (root) => ({ written: applySplash(root, planLocales(root).outputs), notes: [] }) },
];

export const commands: readonly CliCommand[] = [
  { name: "i18n", description: "Extract, check and translate message catalogs.", run: runI18n },
];

/** What `flyck add @flyck/i18n` writes to app.json. */
export const defaultPlugin: CliModule["defaultPlugin"] = ["@flyck/i18n/plugin", { locales: ["en"] }];
