import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    tsconfig: "tsconfig.build.json",
    outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
    report: false,
    entry: ["src/index.ts", "src/core/index.ts", "src/tailwind/plugin.ts", "src/stylex/plugin.ts"],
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
    // Nitro UI's renderer needs the native runtime; unit tests render through a plain stand-in.
    alias: {
      "nitro-ui-renderer": new URL("test/stubs/nitro-ui-renderer.ts", import.meta.url).pathname,
    },
    include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
  },
});
