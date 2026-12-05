import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** What `nitro-router/i18n` imports so plural rules and relative time work on Hermes. */
export const INTL_ID = "virtual:nitro-router/i18n/intl";

// Each `polyfill.js` installs its API only when the runtime lacks it, in dependency order:
// plural rules need canonical locales and `Intl.Locale`, relative time needs plural rules.
const POLYFILLS = [
  "@formatjs/intl-getcanonicallocales/polyfill.js",
  "@formatjs/intl-locale/polyfill.js",
  "@formatjs/intl-pluralrules/polyfill.js",
  "@formatjs/intl-relativetimeformat/polyfill.js",
];
const LOCALE_DATA = ["@formatjs/intl-pluralrules", "@formatjs/intl-relativetimeformat"];

/** An absolute path, so the app's bundle finds the polyfills where nitro-router installed them. */
const resolvePath = (specifier: string) => fileURLToPath(import.meta.resolve(specifier));

/**
 * The data files to try for a locale, most specific first: without Unicode or private-use
 * extensions, then dropping subtags (`pt-PT-u-nu-latn` to `pt-PT`, then `pt`).
 */
function candidates(locale: string): string[] {
  let tag: string;
  try {
    tag = Intl.getCanonicalLocales(locale)[0] ?? locale;
  } catch {
    tag = locale;
  }
  const subtags = tag.split("-");
  const extension = subtags.findIndex((subtag, index) => index > 0 && subtag.length === 1);
  const base = extension === -1 ? subtags : subtags.slice(0, extension);
  const tried = new Set<string>([locale, tag]);
  for (let length = base.length; length > 0; length--) tried.add(base.slice(0, length).join("-"));
  return [...tried];
}

/** The locale's data file, falling back to less specific tags (`en-GB` to `en`) when there is no exact one. */
function localeData(pkg: string, locale: string): string | undefined {
  for (const candidate of candidates(locale)) {
    try {
      const path = resolvePath(`${pkg}/locale-data/${candidate}.js`);
      if (existsSync(path)) return path;
    } catch {
      // No data for this candidate; try the language.
    }
  }
  return undefined;
}

/**
 * The module that loads the Intl polyfills and the plural and relative-time data of the app's
 * locales. Each polyfill installs only when the runtime lacks the API, and the data registers
 * with it. Without locales (i18n off) it is empty.
 */
export function renderIntlPolyfills(locales: readonly string[]): string {
  if (locales.length === 0) return "export {};\n";
  const paths = [...POLYFILLS.map(resolvePath)];
  for (const pkg of LOCALE_DATA) {
    for (const locale of locales) {
      const path = localeData(pkg, locale);
      if (path !== undefined && !paths.includes(path)) paths.push(path);
    }
  }
  return `${paths.map((path) => `import ${JSON.stringify(path)};`).join("\n")}\n`;
}
