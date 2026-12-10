import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    tsconfig: "tsconfig.build.json",
    outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
    report: false,
    entry: ["src/index.ts", "src/plugin/index.ts", "src/cli/index.ts"],
    root: "src",
    unbundle: false,
    format: "esm",
    platform: "neutral",
    target: "es2023",
    dts: true,
    sourcemap: false,
    deps: { neverBundle: true },
  },
  test: {
    // @tanstack/oracles registers its tests through `vitest`; route it to the runner vp runs.
    alias: { vitest: "vite-plus/test" },
    // Inlined so the `vitest` alias reaches @tanstack/oracles inside node_modules.
    server: { deps: { inline: ["@tanstack/oracles"] } },
    include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
    typecheck: { enabled: true, include: ["test/types/**/*.test-d.ts"] },
  },
});
