import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    tsconfig: "tsconfig.build.json",
    outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
    report: false,
    entry: ["src/index.ts", "src/cli/index.ts", "src/plugin/index.ts"],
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
    alias: {
      "nitro-core": new URL("test/stubs/nitro-core.ts", import.meta.url).pathname,
      "nitro-ui-renderer": new URL("test/stubs/nitro-ui-renderer.ts", import.meta.url).pathname,
    },
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
  },
});
