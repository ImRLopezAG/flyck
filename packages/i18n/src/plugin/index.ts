import { realpathSync } from "node:fs";
import { posix, relative, resolve } from "node:path";
import type { Plugin, PluginContext } from "rolldown";
import { contributeFooter, injectRegistration } from "flyck/plugin";
import type { I18nConfig } from "../config";
import { readSrcDirectory } from "flyck/plugin";
import { extract } from "../extract/extract";
import { createCoordinator, included, TRANSLATOR_IMPORT, type CoordinatorResult } from "./coordinator";
import {
  CANONICAL_LOCALES_ID,
  INTL_ID,
  renderCanonicalLocales,
  renderIntlLocaleData,
  renderIntlPolyfills,
} from "./intlPolyfills";
import { likelySubtagsPlugin } from "./likelySubtags";
import { catalogId, CONFIG_ID, renderCatalog, renderConfig, resolvedId } from "./virtualConfig";

export interface I18nPluginContext {
  root: string;
  platform: "ios" | "android" | undefined;
  mode: "development" | "production";
}

export interface I18nPluginOptions {
  /**
   * The locale messages are written in. Must be one of `locales`.
   * @defaultValue "en"
   */
  sourceLocale?: string;
  /** Every locale the app ships, including `sourceLocale`. */
  locales: readonly string[];
  /**
   * Where catalogs live, relative to `srcDirectory`. The default locale's text is the `messages.pot`
   * template; each other locale is `<locale>.po`.
   * @defaultValue "locales"
   */
  catalogsDir?: string;
  /** Globs of source files to extract, relative to the app root. Defaults to every TS file under `srcDirectory`. */
  include?: readonly string[];
}

// Locales become catalog file names and virtual module ids.
const LOCALE = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/;

function fail(message: string): never {
  throw new Error(`@flyck/i18n/plugin: ${message}`);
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
 * flyck/plugin's, relative to the app root; `catalogsDir` resolves from it.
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

const PACKAGE = "@flyck/i18n";

/**
 * `@flyck/i18n`'s bundler plugin, listed in app.json as `@flyck/i18n/plugin` with the app's
 * locales. It registers the `locales` and `translator` types, loads the package's registration
 * and config before the router, and extracts and serves the catalogs.
 */
export default function flyckI18n(context: I18nPluginContext, options: unknown): Plugin[] {
  const plugin = i18nPlugin(context, options);
  const config = readOptions(options);
  contributeFooter(context, PACKAGE, () => ({
    register: {
      locales: `readonly [${config.locales.map((locale) => `'${locale}'`).join(", ")}]`,
      translator: `import('${PACKAGE}').Translator`,
    },
  }));
  return [plugin, likelySubtagsPlugin(), injectRegistration(context, PACKAGE, { module: `${PACKAGE}/entry` })];
}

/** Extracts, checks and rewrites source-first messages, and serves lazy per-locale catalogs. */
export function i18nPlugin(context: I18nPluginContext, options: unknown): Plugin {
  // Module ids are real paths, so a symlinked root (such as macOS /var) must be resolved too.
  const root = realpathSync(resolve(context.root));
  const config = readOptions(options, relative(root, readSrcDirectory(root)) || ".");
  const isBuild = context.mode === "production";
  const coordinator = createCoordinator({ root, options: config });
  const { files } = coordinator;
  const catalogs = [files.source, ...files.targets];
  const virtualIds = new Map<string, () => string>([
    [CONFIG_ID, () => renderConfig(config)],
    // The Intl APIs Hermes lacks, with the source locale's data: untranslated messages fall back
    // to it, even for a locale with no catalog. Other locales' data loads with their catalog.
    [INTL_ID, () => renderIntlPolyfills(config.locales, [config.sourceLocale])],
    [CANONICAL_LOCALES_ID, renderCanonicalLocales],
  ]);
  for (const file of catalogs) {
    virtualIds.set(
      catalogId(file.locale),
      () => renderIntlLocaleData(file.locale) + renderCatalog(file, file === files.source, files.source),
    );
  }

  const nameOf = (file: string) => relative(root, file).split("\\").join("/");
  // Catalogs are this plugin's own output; rescanning on them would loop.
  const relevant = (file: string) => {
    const name = nameOf(file);
    return !name.startsWith("../") && !catalogs.some((catalog) => catalog.path === file) && included(config, name);
  };

  const report = (plugin: Pick<PluginContext, "warn" | "addWatchFile">, result: CoordinatorResult) => {
    if (!isBuild)
      for (const item of result.diagnostics) plugin.warn(`${item.file}:${item.line}:${item.column} ${item.reason}`);
    for (const warning of result.warnings) plugin.warn(warning);
    if (!isBuild) for (const problem of result.problems) plugin.warn(problem);
    return result;
  };

  return {
    name: "flyck:i18n",
    async buildStart() {
      for (const file of catalogs) this.addWatchFile(file.path);
      const result = report(this, await (isBuild ? coordinator.check() : coordinator.extract()));
      for (const file of result.sources) this.addWatchFile(file);
      // A production build fails on what `flyck i18n check` fails on, extraction diagnostics included.
      const failures = [
        ...result.problems,
        ...result.diagnostics.map((item) => `${item.file}:${item.line}:${item.column} ${item.reason}`),
      ];
      if (isBuild && failures.length > 0) this.error(failures.join("\n"));
    },
    async watchChange(id) {
      // The dev server does not run buildStart again. A source edit rescans and rewrites the
      // catalogs; the catalog modules watch those files, so the app reloads with the new text.
      if (!isBuild && relevant(id)) report(this, await coordinator.schedule());
    },
    resolveId: {
      filter: { id: /^virtual:flyck\/i18n\// },
      handler(id) {
        return virtualIds.has(id) ? resolvedId(id) : null;
      },
    },
    load: {
      filter: { id: /^\0virtual:flyck\/i18n\// },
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
