// The gap check runs the oracle files on plain Vitest, which @tanstack/oracles registers its tests
// with; `vp test` runs them through vite.config.ts. oracle-gaps resolves `vite` from this package
// and bundles workspace packages with the esbuild it finds from there: `vite` is vite-plus's Vite 8
// core (the same alias vite-plus uses, so `vp pack` keeps working), and esbuild is a root dev
// dependency it reaches. Run from packages/flyck:
//   bunx oracle-gaps --package . --config vitest.oracles.config.ts \
//     --source src/plugin/tsconfigPaths.ts --seed 20261208
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["src/**/*.oracle.test.ts"] },
});
