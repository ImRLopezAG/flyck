// The gap check runs the oracle files on plain Vitest, which @tanstack/oracles registers its tests
// with; `vp test` runs them through vite.config.ts. oracle-gaps bundles workspace packages with the
// esbuild that `vite` depends on, which vite-plus's core does not ship, so add Vite 7 for the run
// and drop it afterwards (`vp pack` needs `vite` to be vite-plus's core):
//   bun add -D vite@^7 && bunx oracle-gaps --package . --config vitest.oracles.config.ts \
//     --source src/plugin/tsconfigPaths.ts --seed 20261208; bun remove vite
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["src/**/*.oracle.test.ts"] },
});
