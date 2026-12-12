// `flyck i18n extract|check|translate`, ported from rosa's i18n CLI. The options come from
// app.json's @flyck/i18n/plugin entry.
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { I18nConfig } from "../config";
import { readCatalogSnapshot, writeCatalogs } from "../core/catalog-io";
import { compareMessages } from "../core/icu";
import { encodeCatalog } from "../core/storage";
import { catalogFiles, createCoordinator, readSourceSnapshot } from "../plugin/coordinator";
import { readI18nEntry } from "../plugin/entry";

export interface TranslationMessage {
  readonly id: string;
  readonly source: string;
  readonly description?: string;
}

/** What a `--provider` module default-exports. Credentials belong to the adapter. */
export interface TranslationProvider {
  translate(message: TranslationMessage, targetLanguage: string): Promise<string>;
}

const USAGE = "Usage: flyck i18n <extract|check [--strict]|translate --locale <target> --provider <module-path>>";

async function loadProvider(path: string, root: string): Promise<TranslationProvider> {
  const module = (await import(pathToFileURL(resolve(root, path)).href)) as { default?: Partial<TranslationProvider> };
  const provider = module.default;
  if (provider?.translate === undefined || !(provider.translate instanceof Function)) {
    throw new Error("The provider module must default-export an adapter with translate(message, targetLanguage).");
  }
  return provider as TranslationProvider;
}

/** Fills the target locale's untranslated entries through `provider`, refusing ones that change ICU arguments. */
export async function translateCatalog(input: {
  root: string;
  options: I18nConfig;
  locale: string;
  provider: TranslationProvider;
}): Promise<{ problems: string[]; translated: string[] }> {
  const { provider, locale, root, options } = input;
  if (locale === options.sourceLocale || !options.locales.includes(locale)) {
    throw new Error("Select a configured target locale with --locale.");
  }
  const { source: sourceFile } = catalogFiles(root, options);
  const { catalog: source, text: sourceText } = readSourceSnapshot(sourceFile);
  if (!source) throw new Error("The source catalog is missing; run flyck i18n extract first.");
  const path = resolve(root, options.catalogsDir, `${locale}.po`);
  const { catalog: target, text: targetText } = readCatalogSnapshot(path, false);
  if (!target) throw new Error("The target catalog is missing; run flyck i18n extract first.");
  if (source.locale !== options.sourceLocale || target.locale !== locale) {
    throw new Error("Catalog locale headers do not match app.json.");
  }
  const messages = { ...target.messages };
  const translated: string[] = [];
  const problems: string[] = [];
  for (const id of Object.keys(source.messages).sort()) {
    const record = source.messages[id]!;
    const existing = target.messages[id];
    if (
      record.state !== "active" ||
      !existing ||
      existing.obsolete ||
      existing.fuzzy ||
      existing.source !== record.message ||
      existing.message !== ""
    ) {
      continue;
    }
    let message: unknown;
    try {
      const request: TranslationMessage =
        record.description === undefined
          ? { id, source: record.message }
          : { id, source: record.message, description: record.description };
      message = await provider.translate(request, locale);
    } catch {
      problems.push(`${id}: provider translation failed; entry unchanged.`);
      continue;
    }
    if (typeof message !== "string" || !/\S/.test(message)) {
      problems.push(`${id}: provider returned an empty or non-string translation; entry unchanged.`);
      continue;
    }
    const issues = compareMessages(id, record.message, message);
    if (issues.length > 0) {
      problems.push(...issues.map((issue) => issue.message));
      continue;
    }
    messages[id] = { ...existing, message };
    translated.push(id);
  }
  if (translated.length > 0) {
    // Fails without writing when either catalog changed while the provider ran.
    writeCatalogs(
      dirname(path),
      [{ path, before: targetText, next: encodeCatalog({ ...target, messages }) }],
      [{ path: sourceFile.path, before: sourceText }],
    );
  }
  return { problems, translated };
}

/**
 * `check --strict`: the active ids each target catalog leaves untranslated, as problems.
 * The runtime shows English for an empty or fuzzy entry, so both count.
 */
export function untranslatedProblems(root: string, options: I18nConfig): string[] {
  const { source: sourceFile, targets } = catalogFiles(root, options);
  const source = readSourceSnapshot(sourceFile).catalog;
  if (!source) return [];
  const problems: string[] = [];
  for (const file of targets) {
    const target = readCatalogSnapshot(file.path, false).catalog;
    if (!target) continue;
    const empty: string[] = [];
    const fuzzy: string[] = [];
    for (const id of Object.keys(source.messages).sort()) {
      if (source.messages[id]!.state !== "active") continue;
      const record = target.messages[id];
      if (!record || record.obsolete || record.message === "") empty.push(id);
      else if (record.fuzzy) fuzzy.push(id);
    }
    const list = (ids: string[]) =>
      ids.map((id) => `  ${id}: ${JSON.stringify(source.messages[id]!.message)}`).join("\n");
    if (empty.length)
      problems.push(`${file.name} has ${empty.length} untranslated ${file.locale} entries:\n${list(empty)}`);
    if (fuzzy.length)
      problems.push(`${file.name} has ${fuzzy.length} fuzzy ${file.locale} entries to review:\n${list(fuzzy)}`);
  }
  return problems;
}

function parseFlags(rest: readonly string[]) {
  const flags = new Map<string, string>();
  for (let index = 0; index < rest.length; index += 2) {
    const flag = rest[index]!;
    if (flag === "--strict") {
      if (flags.has(flag)) throw new Error(`Invalid argument: ${flag}`);
      flags.set(flag, "");
      index -= 1;
      continue;
    }
    const value = rest[index + 1];
    if (!["--locale", "--provider"].includes(flag) || !value || value.startsWith("--") || flags.has(flag)) {
      throw new Error(`Invalid argument: ${flag}`);
    }
    flags.set(flag, value);
  }
  return flags;
}

/** Runs `flyck i18n <command>` from the app root; returns the exit code. */
export async function runI18n(root: string, args: readonly string[]): Promise<number> {
  try {
    const [command, ...rest] = args;
    if (command !== "extract" && command !== "check" && command !== "translate") throw new Error(USAGE);
    const flags = parseFlags(rest);
    if (command === "translate" && (!flags.has("--provider") || !flags.has("--locale"))) {
      throw new Error("translate needs --provider <module-path> and --locale <target>; no catalogs were written.");
    }
    if (command !== "translate" && (flags.has("--provider") || flags.has("--locale"))) {
      throw new Error("--provider and --locale are only for translate.");
    }
    if (command !== "check" && flags.has("--strict")) throw new Error("--strict is only for check.");
    const options = readI18nEntry(root);
    if (options === undefined) throw new Error('app.json has no "@flyck/i18n/plugin" entry in bundler.plugins.');
    if (command === "translate") {
      const result = await translateCatalog({
        root,
        options,
        locale: flags.get("--locale")!,
        provider: await loadProvider(flags.get("--provider")!, root),
      });
      for (const problem of result.problems) console.error(problem);
      console.log(`flyck i18n: translated ${result.translated.length} entries.`);
      return result.problems.length > 0 ? 1 : 0;
    }
    const result = await createCoordinator({ root, options })[command]();
    const problems = [
      ...result.problems,
      ...result.diagnostics.map((item) => `${item.file}:${item.line}:${item.column} ${item.reason}`),
      ...(flags.has("--strict") ? untranslatedProblems(root, options) : []),
    ];
    for (const problem of problems) console.error(problem);
    for (const warning of result.warnings) console.warn(warning);
    console.log(
      result.written.length > 0 ? `flyck i18n: wrote ${result.written.join(", ")}` : "flyck i18n: catalogs unchanged.",
    );
    return problems.length > 0 ? 1 : 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}
