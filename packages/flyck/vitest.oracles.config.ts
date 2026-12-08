// The gap check (`oracle-gaps --config vitest.oracles.config.ts`) runs the oracle files on plain
// Vitest, which @tanstack/oracles registers its tests with; `vp test` runs them through vite.config.ts.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["src/**/*.oracle.test.ts"] },
});
