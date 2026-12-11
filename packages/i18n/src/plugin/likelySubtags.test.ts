import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInThisContext } from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
import { rolldown } from "rolldown";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import {
  likelySubtagsPlugin,
  packCanonicalLocalesModule,
  packLikelySubtags,
  renderLikelySubtags,
} from "./likelySubtags";

// The copy of the canonical-locales package that `intl-locale` imports, as the app bundle does.
const LOCALE_POLYFILL = fileURLToPath(import.meta.resolve("@formatjs/intl-locale/polyfill.js"));
const INDEX = createRequire(LOCALE_POLYFILL).resolve("@formatjs/intl-getcanonicallocales");
const original = (await import(/* @vite-ignore */ pathToFileURL(INDEX).href)) as {
  likelySubtags: Record<string, string>;
  getCanonicalLocales: (locales: string | readonly string[]) => string[];
};

const intl = Intl as unknown as Record<string, unknown>;
const nativeLocale = intl.Locale;
let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "flyck-likely-"));
});

afterEach(() => {
  intl.Locale = nativeLocale;
  rmSync(directory, { recursive: true, force: true });
});

const decode = (code: string) => runInThisContext(`(${code})`) as Record<string, string>;

test("the packed table has every key and value of formatjs's, in the same order", () => {
  const packed = packLikelySubtags(original.likelySubtags)!;
  expect(packed).toBeDefined();
  const table = decode(renderLikelySubtags(packed));
  expect(Object.entries(table)).toEqual(Object.entries(original.likelySubtags));
  expect(Object.hasOwn(table, "es")).toBe(true);
  expect(table["und-419"]).toBe(original.likelySubtags["und-419"]);
  expect(Object.hasOwn(table, "toString")).toBe(false);
  expect(table["no-such-tag"]).toBeUndefined();
});

test("decodes the table on first use, not when the module is evaluated", () => {
  const packed = packLikelySubtags({ en: "en-Latn-US" })!;
  const code = renderLikelySubtags(packed).replace('.split(",")', '.split(","); globalThis.__decoded = true');
  const scope = globalThis as { __decoded?: boolean };
  delete scope.__decoded;
  const table = decode(code);
  expect(scope.__decoded).toBeUndefined();
  expect(table.en).toBe("en-Latn-US");
  expect(scope.__decoded).toBe(true);
  delete scope.__decoded;
});

test("leaves a table it cannot pack losslessly", () => {
  expect(packLikelySubtags({ en: "en-Latn-US", "und-x": "a;b" })).toBeUndefined();
  expect(packCanonicalLocalesModule("export const likelySubtags = {};\n")).toBeUndefined();
});

test("the rewritten module canonicalizes and exports the same table as formatjs's", async () => {
  const result = packCanonicalLocalesModule(readFileSync(INDEX, "utf8"))!;
  expect(result).toBeDefined();
  expect(result.code).not.toMatch(/"aa": "aa-Latn-ET"/);
  const file = join(directory, "index.mjs");
  writeFileSync(file, result.code.replace(/^\/\/# sourceMappingURL=.*$/m, ""));
  const packed = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as typeof original;
  expect(Object.entries(packed.likelySubtags)).toEqual(Object.entries(original.likelySubtags));
  // A territory alias with several replacements picks one through the likely subtags.
  const tags = ["ru-SU", "hy-SU", "und-SU", "sr-YU", "iw", "en-u-kn-yes", "zh-hant-tw", "es-419"];
  for (const tag of tags) expect(packed.getCanonicalLocales(tag)).toEqual(original.getCanonicalLocales(tag));
});

test("Intl.Locale maximizes and minimizes through the packed table in a bundle", async () => {
  delete intl.Locale;
  const entry = join(directory, "entry.mjs");
  writeFileSync(entry, `import ${JSON.stringify(LOCALE_POLYFILL)};\n`);
  const bundle = await rolldown({ input: entry, plugins: [likelySubtagsPlugin()], logLevel: "silent" });
  try {
    const { output } = await bundle.generate({ format: "esm" });
    const code = output[0].code;
    expect(code).not.toMatch(/"aa": "aa-Latn-ET"/);
    const file = join(directory, "bundle.mjs");
    writeFileSync(file, code);
    await import(/* @vite-ignore */ pathToFileURL(file).href);
  } finally {
    await bundle.close();
  }
  const Locale = intl.Locale as typeof Intl.Locale;
  expect(Locale).not.toBe(nativeLocale);
  const expected: Record<string, [string, string]> = {
    "es-MX": ["es-Latn-MX", "es-MX"],
    "zh-TW": ["zh-Hant-TW", "zh-TW"],
    sr: ["sr-Cyrl-RS", "sr"],
    "und-419": ["es-Latn-419", "es-419"],
    "und-Arab": ["ar-Arab-EG", "ar"],
    en: ["en-Latn-US", "en"],
  };
  for (const [tag, [maximal, minimal]] of Object.entries(expected)) {
    expect(new Locale(tag).maximize().toString()).toBe(maximal);
    expect(new Locale(tag).minimize().toString()).toBe(minimal);
  }
});
