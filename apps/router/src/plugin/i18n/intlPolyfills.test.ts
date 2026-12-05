import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { renderIntlPolyfills } from "./intlPolyfills";

// Hermes lacks these; the test runtime has them, so they are removed as Hermes would.
const intl = Intl as unknown as Record<string, unknown>;
const native = { PluralRules: intl.PluralRules, RelativeTimeFormat: intl.RelativeTimeFormat };
let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "nitro-router-intl-"));
  delete intl.PluralRules;
  delete intl.RelativeTimeFormat;
});

afterEach(() => {
  Object.assign(intl, native);
  rmSync(directory, { recursive: true, force: true });
});

async function load(locales: readonly string[]) {
  const file = join(directory, "intl.mjs");
  writeFileSync(file, renderIntlPolyfills(locales));
  await import(/* @vite-ignore */ pathToFileURL(file).href);
}

test("installs plural rules and relative time with the app's locales when the runtime lacks them", async () => {
  await load(["en", "es"]);
  const plurals = new Intl.PluralRules("es");
  expect([plurals.select(1), plurals.select(2)]).toEqual(["one", "other"]);
  expect(new Intl.PluralRules("en", { type: "ordinal" }).select(2)).toBe("two");
  expect(new Intl.RelativeTimeFormat("es", { numeric: "auto" }).format(-1, "day")).toBe("ayer");
  expect(new Intl.RelativeTimeFormat("en").format(2, "day")).toBe("in 2 days");
});

test("loads the language's data for a regional locale", () => {
  expect(renderIntlPolyfills(["en-GB"])).toMatch(/intl-pluralrules\/locale-data\/en\.js/);
});

test("is empty without locales", () => {
  expect(renderIntlPolyfills([])).toBe("export {};\n");
});

test("loads the regional data, not the language's, for a locale with a Unicode extension", () => {
  // pt-PT and pt disagree on zero ("other" and "one"), so the regional file matters.
  const module = renderIntlPolyfills(["pt-PT-u-nu-latn"]);
  expect(module).toMatch(/intl-pluralrules\/locale-data\/pt-PT\.js/);
  expect(module).not.toMatch(/intl-pluralrules\/locale-data\/pt\.js/);
});
