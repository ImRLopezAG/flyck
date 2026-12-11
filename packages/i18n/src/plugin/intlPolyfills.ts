import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

/** What `@flyck/i18n` imports so plural rules and relative time work on Hermes. */
export const INTL_ID = "virtual:flyck/i18n/intl";

/** An absolute path, so the app's bundle finds the polyfills where flyck installed them. */
const resolvePath = (specifier: string) => fileURLToPath(import.meta.resolve(specifier));

// Hermes on iOS and Android has `Intl.getCanonicalLocales`, but it fails formatjs's check (iOS
// does not canonicalize at all), and lacks `Intl.Locale`, `Intl.PluralRules` and
// `Intl.RelativeTimeFormat`. So both platforms need the same polyfills, each still guarded by its
// runtime check. Each `polyfill.js` installs its API only when the runtime lacks it, in dependency
// order: plural rules need canonical locales and `Intl.Locale`, relative time needs plural rules.
const LOCALE_POLYFILL = "@formatjs/intl-locale/polyfill.js";
const POLYFILLS = [
  LOCALE_POLYFILL,
  "@formatjs/intl-pluralrules/polyfill.js",
  "@formatjs/intl-relativetimeformat/polyfill.js",
];
const LOCALE_DATA = ["@formatjs/intl-pluralrules", "@formatjs/intl-relativetimeformat"];

/** The module that installs `Intl.getCanonicalLocales`, evaluated before the other polyfills. */
export const CANONICAL_LOCALES_ID = "virtual:flyck/i18n/canonical-locales";

/**
 * Installs `Intl.getCanonicalLocales` when the runtime's fails formatjs's check. The package's
 * `polyfill.js` is a self-contained bundle with its own copy of the locale alias table (about
 * 240 KiB), which `intl-locale` already brings through the package index. So this takes the
 * function from the copy `intl-locale` imports, and the table ships once.
 */
export function renderCanonicalLocales(): string {
  const fromLocale = createRequire(resolvePath(LOCALE_POLYFILL));
  const check = fromLocale.resolve("@formatjs/intl-getcanonicallocales/should-polyfill.js");
  const index = fromLocale.resolve("@formatjs/intl-getcanonicallocales");
  return [
    `import { shouldPolyfill } from ${JSON.stringify(check)};`,
    `import { getCanonicalLocales } from ${JSON.stringify(index)};`,
    "if (shouldPolyfill()) {",
    '  Object.defineProperty(Intl, "getCanonicalLocales", { value: getCanonicalLocales, writable: true, configurable: true });',
    "}",
    "",
  ].join("\n");
}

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

/** The plural and relative-time data files for `locale`, as import statements. */
function localeDataImports(locale: string): string[] {
  const paths: string[] = [];
  for (const pkg of LOCALE_DATA) {
    const path = localeData(pkg, locale);
    if (path !== undefined && !paths.includes(path)) paths.push(path);
  }
  return paths.map((path) => `import ${JSON.stringify(path)};`);
}

/**
 * The module that loads the Intl polyfills, which install only when the runtime lacks the API,
 * and the plural and relative-time data of `eager` (by default every locale). Other locales'
 * data loads with their catalog chunk, through `renderIntlLocaleData`. Without locales (i18n
 * off) it is empty.
 */
export function renderIntlPolyfills(locales: readonly string[], eager: readonly string[] = locales): string {
  if (locales.length === 0) return "export {};\n";
  const lines = [
    `import ${JSON.stringify(CANONICAL_LOCALES_ID)};`,
    ...POLYFILLS.map((path) => `import ${JSON.stringify(resolvePath(path))};`),
  ];
  for (const locale of eager) for (const line of localeDataImports(locale)) if (!lines.includes(line)) lines.push(line);
  return `${lines.join("\n")}\n`;
}

/**
 * Imports for the top of a locale's catalog module: the polyfills first, so the data registers
 * with them, then that locale's plural and relative-time data. The data is evaluated when the
 * catalog chunk loads, which is before any of its messages is formatted.
 */
export function renderIntlLocaleData(locale: string): string {
  return [`import ${JSON.stringify(INTL_ID)};`, ...localeDataImports(locale)].map((line) => `${line}\n`).join("");
}
