import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    tsconfig: "tsconfig.build.json",
    outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
    report: false,
    entry: ["src/index.ts", "src/register.ts", "src/plugin/index.ts", "src/cli/index.ts"],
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
    // Tests run under Node's export conditions, which select router-core's server build.
    alias: {
      "flyck/cli-kit": new URL("../flyck/src/cli-kit/index.ts", import.meta.url).pathname,
      "flyck/plugin": new URL("../flyck/src/plugin/index.ts", import.meta.url).pathname,
      "flyck/kit": new URL("../flyck/src/kit/index.ts", import.meta.url).pathname,
      "flyck/state": new URL("../flyck/src/state/index.ts", import.meta.url).pathname,
      "flyck/extensions": new URL("../flyck/src/extensions/index.ts", import.meta.url).pathname,
      flyck: new URL("../flyck/src/index.ts", import.meta.url).pathname,
      "@tanstack/router-core/isServer": "@tanstack/router-core/dist/esm/isServer/client.js",
      // Nitro UI's renderer needs the native runtime; unit tests render through a plain stand-in.
      "nitro-ui-renderer": new URL("../flyck/test/stubs/nitro-ui-renderer.tsx", import.meta.url).pathname,
      // The components import nitro-core, which needs the native runtime too.
      "nitro-core": new URL("../flyck/test/stubs/nitro-core.ts", import.meta.url).pathname,
      "nitro-ui-core": new URL("../flyck/test/stubs/nitro-ui-core.ts", import.meta.url).pathname,
      "virtual:flyck/i18n/intl": new URL("../flyck/test/stubs/empty.ts", import.meta.url).pathname,
    },
    // flyck and @flyck/style are built output that imports the renderer too; inline them so the stand-ins apply.
    server: {
      deps: {
        inline: [/node_modules\/flyck\//, /packages\/flyck\/dist\//, /@flyck\/style/, /packages\/style\/dist\//],
      },
    },
    include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
    typecheck: { enabled: true, include: ["test/types/**/*.test-d.ts"] },
  },
});
