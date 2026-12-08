import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";

test("the router entry installs the Intl polyfills before the config registers", () => {
  const source = readFileSync(join(import.meta.dirname, "entry.ts"), "utf8");
  const polyfills = source.indexOf('import "virtual:flyck/i18n/intl";');
  expect(polyfills).toBeGreaterThan(-1);
  expect(polyfills).toBeLessThan(source.indexOf("configureI18n(config)"));
});
