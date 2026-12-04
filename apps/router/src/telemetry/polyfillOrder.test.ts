import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";

// The telemetry plugin prepends `import "nitro-router/telemetry"` to nitro-router/entry, so this
// module evaluates before the entry's own polyfill import. Debug bundles keep seroval, which reads
// `Symbol.*.description` at load, so the polyfills must load first here too.
test("telemetry loads the Hermes polyfills before anything that reaches router-core", () => {
  const source = readFileSync(join(import.meta.dirname, "index.ts"), "utf8");
  const firstImport = source.match(/^import\s[^;]*;/m)?.[0];
  expect(firstImport).toBe('import "../polyfills";');
});
