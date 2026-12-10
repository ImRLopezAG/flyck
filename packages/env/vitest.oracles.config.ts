// The gap check runs the oracle files on plain Vitest, which @tanstack/oracles registers its tests
// with; `vp test` runs them through vite.config.ts. See packages/flyck/vitest.oracles.config.ts for
// why `vite` is vite-plus's Vite 8 core here. Run from packages/env:
//   bunx oracle-gaps --package . --config vitest.oracles.config.ts \
//     --source src/plugin/loadEnvFiles.ts --seed 20261208 (and src/plugin/scope.ts)
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["src/**/*.oracle.test.ts"] },
});
