import { defineConfig } from "vite-plus";

export default defineConfig({
  // Only the bundler/CLI plugin is built: Node loads it from node_modules, where it can't strip types.
  // The device APIs ship as TypeScript source for the app bundler.
  pack: {
    tsconfig: "tsconfig.build.json",
    outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
    report: false,
    entry: ["plugin/index.ts"],
    root: ".",
    unbundle: false,
    format: "esm",
    platform: "node",
    target: "es2023",
    dts: true,
    sourcemap: false,
    deps: { neverBundle: true },
  },
  test: {
    // The specs' generated bindings require nitro-core, which needs the native runtime.
    alias: { "nitro-core": new URL("test/stubs/nitro-core.ts", import.meta.url).pathname },
    include: ["test/**/*.test.ts", "plugin/**/*.test.ts"],
  },
});
