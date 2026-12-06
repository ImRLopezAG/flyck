import { realpathSync } from "node:fs";
import { posix, relative, resolve } from "node:path";
import type { Plugin, PluginContext } from "rolldown";
import type { I18nConfig } from "../../i18n/config";
import { readSrcDirectory } from "../conventions";
import { extract } from "../../i18n/extract/extract";
import { createCoordinator, included, TRANSLATOR_IMPORT, type CoordinatorResult } from "./coordinator";
import { catalogId, CONFIG_ID, renderCatalog, renderConfig, resolvedId } from "./virtualConfig";

export interface I18nPluginContext {
  root: string;
  platform: "ios" | "android" | undefined;
  mode: "development" | "production";
}

export interface I18nPluginOptions {
  /** The locale messages are written in. Must be one of `locales`. Defaults to `en`. */
  sourceLocale?: string;
  /** Every locale the app ships, including `sourceLocale`. */
  locales: readonly string[];
  /** Where `<locale>.po` catalogs live, relative to `srcDirectory`. Defaults to `locales`. */
  catalogsDir?: string;
  /** Globs of source files to extract, relative to the app root. Defaults to every TS file under `srcDirectory`. */
  include?: readonly string[];
}

// Locales become catalog file names and virtual module ids.
const LOCALE = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/;

function fail(message: string): never {
  throw new Error(`nitro-router/plugin/i18n: ${message}`);
}

function stringList(value: unknown, name: string): string[] {
  if (!Array.isArray(value) || value.length === 0) fail(`option ${name} must be a non-empty array of strings.`);
  for (const item of value) {
    if (typeof item !== "string" || item === "") fail(`option ${name} must contain only non-empty strings.`);
  }
  return [...new Set(value as string[])];
}

/**
 * Accepts only the known serializable fields and returns a frozen copy. `srcDirectory` is
 * nitro-router/plugin's, relative to the app root; `catalogsDir` resolves from it.
 */
export function readOptions(options: unknown, srcDirectory = "src"): I18nConfig {
  if (typeof options !== "object" || options === null || Array.isArray(options)) fail("options must be an object.");
  const value = options as Record<string, unknown>;
  for (const key of Object.keys(value)) {
    if (!["sourceLocale", "locales", "catalogsDir", "include"].includes(key)) fail(`unknown option ${key}.`);
  }
  const locales = stringList(value.locales, "locales");
  for (const locale of locales) if (!LOCALE.test(locale)) fail(`locale "${locale}" is not a valid locale tag.`);
  const sourceLocale = value.sourceLocale ?? "en";
  if (typeof sourceLocale !== "string" || !locales.includes(sourceLocale)) {
    fail("option sourceLocale must be one of locales.");
  }
  const catalogsOption = value.catalogsDir ?? "locales";
  if (typeof catalogsOption !== "string" || catalogsOption === "") {
    fail("option catalogsDir must be a non-empty string.");
  }
  const source = posix.normalize(srcDirectory.split("\\").join("/")).replace(/\/$/, "");
  const catalogsDir = `./${posix.join(source, catalogsOption)}`;
  const include =
    value.include === undefined
      ? [`${source === "." ? "" : `${source}/`}**/*.{ts,tsx}`]
      : stringList(value.include, "include");
  return Object.freeze({
    sourceLocale,
    locales: Object.freeze(locales),
    catalogsDir,
    include: Object.freeze(include),
  });
}

const SOURCE_FILE = /\.[cm]?[jt]sx?(?:\?.*)?$/;

/** Extracts, checks and rewrites source-first messages, and serves lazy per-locale catalogs. */
export default function i18nPlugin(context: I18nPluginContext, options: unknown): Plugin {
  // Module ids are real paths, so a symlinked root (such as macOS /var) must be resolved too.
  const root = realpathSync(resolve(context.root));
  const config = readOptions(options, relative(root, readSrcDirectory(root)) || ".");
  const isBuild = context.mode === "production";
  const coordinator = createCoordinator({ root, options: config });
  const { files } = coordinator;
  const catalogs = [files.source, ...files.targets];
  const virtualIds = new Map<string, () => string>([[CONFIG_ID, () => renderConfig(config)]]);
  for (const file of catalogs) {
    virtualIds.set(catalogId(file.locale), () => renderCatalog(file, file === files.source, files.source));
  }

  const nameOf = (file: string) => relative(root, file).split("\\").join("/");
  // Catalogs are this plugin's own output; rescanning on them would loop.
  const relevant = (file: string) => {
    const name = nameOf(file);
    return !name.startsWith("../") && !catalogs.some((catalog) => catalog.path === file) && included(config, name);
  };

  const report = (plugin: Pick<PluginContext, "warn" | "addWatchFile">, result: CoordinatorResult) => {
    for (const item of result.diagnostics) plugin.warn(`${item.file}:${item.line}:${item.column} ${item.reason}`);
    for (const warning of result.warnings) plugin.warn(warning);
    if (!isBuild) for (const problem of result.problems) plugin.warn(problem);
    return result;
  };

  return {
    name: "nitro-router:i18n",
    async buildStart() {
      for (const file of catalogs) this.addWatchFile(file.path);
      const result = report(this, await (isBuild ? coordinator.check() : coordinator.extract()));
      for (const file of result.sources) this.addWatchFile(file);
      if (isBuild && result.problems.length > 0) this.error(result.problems.join("\n"));
    },
    async watchChange(id) {
      // The dev server does not run buildStart again. A source edit rescans and rewrites the
      // catalogs; the catalog modules watch those files, so the app reloads with the new text.
      if (!isBuild && relevant(id)) report(this, await coordinator.schedule());
    },
    resolveId: {
      filter: { id: /^virtual:nitro-router\/i18n\// },
      handler(id) {
        return virtualIds.has(id) ? resolvedId(id) : null;
      },
    },
    load: {
      filter: { id: /^\0virtual:nitro-router\/i18n\// },
      handler(id) {
        const render = virtualIds.get(id.slice(1));
        if (render === undefined) return null;
        for (const file of catalogs) {
          if (id === resolvedId(catalogId(file.locale))) {
            this.addWatchFile(file.path);
            this.addWatchFile(files.source.path);
          }
        }
        return render();
      },
    },
    transform: {
      filter: { id: SOURCE_FILE, code: TRANSLATOR_IMPORT },
      handler(code, id) {
        const [file = ""] = id.split("?");
        if (!relevant(file)) return null;
        const result = extract(code, nameOf(file), undefined, isBuild);
        if (result.code === code) return null;
        return { code: result.code, map: result.map };
      },
    },
  };
}
