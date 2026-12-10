import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    tsconfig: "tsconfig.build.json",
    outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
    report: false,
    entry: [
      "src/index.ts",
      "src/register.ts",
      "src/entry.ts",
      "src/plugin/index.ts",
      "src/cli/index.ts",
      "src/testing.ts",
    ],
    root: "src",
    unbundle: false,
    format: "esm",
    platform: "neutral",
    target: "es2023",
    dts: true,
    sourcemap: false,
    deps: { neverBundle: true },
    // The entry declarations import the bundler's Intl virtual module; ship its ambient declaration.
    copy: [{ from: "types/virtual-intl.d.ts", to: "dist" }],
    outputOptions: {
      banner: (chunk) => {
        if (!chunk.fileName.endsWith(".d.ts")) return "";
        const up = "../".repeat(chunk.fileName.split("/").length - 1) || "./";
        return `/// <reference path="${up}virtual-intl.d.ts" />`;
      },
    },
  },
  test: {
    // Tests run under Node's export conditions, which select router-core's server build.
    alias: {
      // @tanstack/oracles registers its tests through `vitest`; route it to the runner vp runs.
      vitest: "vite-plus/test",
      "@tanstack/router-core/isServer": "@tanstack/router-core/dist/esm/isServer/client.js",
      // Nitro UI's renderer needs the native runtime; unit tests render through a plain stand-in.
      "nitro-ui-renderer": new URL("test/stubs/nitro-ui-renderer.tsx", import.meta.url).pathname,
      "nitro-core": new URL("test/stubs/nitro-core.ts", import.meta.url).pathname,
      "nitro-ui-core": new URL("test/stubs/nitro-ui-core.ts", import.meta.url).pathname,
      // Node has the Intl APIs the app bundle polyfills for Hermes.
      "virtual:flyck/i18n/intl": new URL("test/stubs/empty.ts", import.meta.url).pathname,
    },
    // flyck is built output that imports the renderer too; inline it so the stand-ins apply.
    server: { deps: { inline: ["@tanstack/oracles", /node_modules\/flyck\//, /packages\/flyck\/dist\//] } },
    include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
    typecheck: { enabled: true, include: ["test/types/**/*.test-d.ts"] },
  },
});
