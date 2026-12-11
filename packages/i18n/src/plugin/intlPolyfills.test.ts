import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { CANONICAL_LOCALES_ID, renderCanonicalLocales, renderIntlPolyfills } from "./intlPolyfills";

// The test runtime has the whole of `Intl`; each test takes away what Hermes lacks on iOS and
// Android (Nitro UI 0.6.0, probed in Release builds): `Intl.Locale`, `Intl.PluralRules` and
// `Intl.RelativeTimeFormat`, and a `getCanonicalLocales` that does not canonicalize (iOS).
const intl = Intl as unknown as Record<string, unknown>;
const native = {
  Locale: intl.Locale,
  PluralRules: intl.PluralRules,
  RelativeTimeFormat: intl.RelativeTimeFormat,
  getCanonicalLocales: intl.getCanonicalLocales,
};
const hermesCanonicalLocales = (locales?: string | readonly string[]) =>
  locales === undefined ? [] : [locales].flat();
let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "flyck-intl-"));
  delete intl.Locale;
  delete intl.PluralRules;
  delete intl.RelativeTimeFormat;
  intl.getCanonicalLocales = hermesCanonicalLocales;
});

afterEach(() => {
  Object.assign(intl, native);
  rmSync(directory, { recursive: true, force: true });
});

/** Writes the virtual modules to files, as the bundler serves them, and evaluates the entry. */
async function load(locales: readonly string[]) {
  const canonical = join(directory, "canonical.mjs");
  writeFileSync(canonical, renderCanonicalLocales());
  const file = join(directory, "intl.mjs");
  writeFileSync(file, renderIntlPolyfills(locales).replace(CANONICAL_LOCALES_ID, pathToFileURL(canonical).href));
  await import(/* @vite-ignore */ pathToFileURL(file).href);
}

test("installs plural rules and relative time with the app's locales when the runtime lacks them", async () => {
  await load(["en", "es"]);
  const plurals = new Intl.PluralRules("es");
  expect([plurals.select(1), plurals.select(2)]).toEqual(["one", "other"]);
  expect(new Intl.PluralRules("en", { type: "ordinal" }).select(2)).toBe("two");
  expect(new Intl.RelativeTimeFormat("es", { numeric: "auto" }).format(-1, "day")).toBe("ayer");
  expect(new Intl.RelativeTimeFormat("en").format(2, "day")).toBe("in 2 days");
  // A device locale with no data of its own matches the language's data through `Intl.Locale`.
  expect(new Intl.PluralRules("es-MX").resolvedOptions().locale).toBe("es");
  expect(new (Intl as unknown as { Locale: typeof Intl.Locale }).Locale("es-MX").maximize().script).toBe("Latn");
  expect(Intl.getCanonicalLocales("iw")).toEqual(["he"]);
});

test("ships the locale alias table once, from the copy intl-locale imports", () => {
  const module = renderIntlPolyfills(["en"]);
  expect(module).not.toMatch(/intl-getcanonicallocales/);
  expect(module.indexOf(CANONICAL_LOCALES_ID)).toBeLessThan(module.indexOf("intl-locale/polyfill.js"));
  const canonical = renderCanonicalLocales();
  expect(canonical).not.toMatch(/\/polyfill\.js/);
  expect(canonical).toMatch(/intl-getcanonicallocales\/index\.js/);
  expect(canonical).toMatch(/intl-getcanonicallocales\/should-polyfill\.js/);
});

test("replaces a getCanonicalLocales that does not canonicalize", async () => {
  const file = join(directory, "canonical.mjs");
  writeFileSync(file, renderCanonicalLocales());
  await import(/* @vite-ignore */ pathToFileURL(file).href);
  expect(Intl.getCanonicalLocales(["EN-us", "iw"])).toEqual(["en-US", "he"]);
});

test("keeps a getCanonicalLocales that passes the runtime check", async () => {
  const conforming = (locales: string | readonly string[]) =>
    [locales].flat().map((tag) => (tag === "en-u-kn-yes" ? "en-u-kn" : tag));
  intl.getCanonicalLocales = conforming;
  const file = join(directory, "canonical.mjs");
  writeFileSync(file, renderCanonicalLocales());
  await import(/* @vite-ignore */ pathToFileURL(file).href);
  expect(Intl.getCanonicalLocales).toBe(conforming);
});

test("loads the language's data for a regional locale", () => {
  expect(renderIntlPolyfills(["en-GB"])).toMatch(/intl-pluralrules\/locale-data\/en\.js/);
});

test("loads the regional data, not the language's, for a locale with a Unicode extension", () => {
  // pt-PT and pt disagree on zero ("other" and "one"), so the regional file matters.
  const module = renderIntlPolyfills(["pt-PT-u-nu-latn"]);
  expect(module).toMatch(/intl-pluralrules\/locale-data\/pt-PT\.js/);
  expect(module).not.toMatch(/intl-pluralrules\/locale-data\/pt\.js/);
});
