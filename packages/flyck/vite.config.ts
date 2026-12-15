import { minifySync } from "rolldown/experimental";
import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    tsconfig: "tsconfig.build.json",
    outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
    report: false,
    define: { "process.env.FLYCK_PACKAGED": '"1"' },
    // Keep Node tooling compact without changing the mobile runtime or its stack traces.
    plugins: [
      {
        name: "flyck-compact-tools",
        renderChunk(code, chunk) {
          if (
            chunk.fileName.endsWith(".js") &&
            chunk.moduleIds.some((id) => /\/src\/(?:mcp\/|cli\/ai\.ts$)/.test(id))
          ) {
            return minifySync(chunk.fileName, code).code;
          }
        },
      },
    ],
    // Keep API docs in declarations without duplicating them in executable JavaScript.
    outputOptions: { comments: { jsdoc: false, legal: true, annotation: true } },
    entry: [
      // extensions — begin
      "src/extensions/index.ts",
      "src/extensions/in-tree.ts",
      ...["theme", "splash"].map((name) => `src/${name}/register.ts`),
      // extensions — end
      "src/polyfills.ts",
      "src/index.ts",
      "src/internal.ts",
      "src/plugin/index.ts",

      "src/entry/index.tsx",
      "src/motion/index.ts",
      "src/state/index.ts",
      "src/store/index.ts",
      "src/socket/index.ts",
      // The dev server's route hot update runtime; only route files in dev bundles import it.
      "src/router/hot.ts",

      // kit — begin
      "src/kit/index.ts",
      "src/kit/testing.ts",
      "src/kit/inspection.ts",
      // kit — end
      "src/cli/index.ts",
      "src/mcp/index.ts",
      // cli-discovery — begin
      "src/cli-kit/index.ts",
      // cli-discovery — end
      // device — begin
      "src/device/index.ts",
      // device — end
      // db — begin
      // db — end
      // notifications — begin

      // notifications — end
      // permissions — begin

      // permissions — end
    ],
    root: "src",
    unbundle: false,
    format: "esm",
    platform: "neutral",
    target: "es2023",
    dts: true,
    sourcemap: false,
    deps: { neverBundle: true },
  },
  // paths — begin
  // Tests resolve tsconfig `paths` aliases as app bundles do.
  resolve: { tsconfigPaths: true },
  // paths — end
  test: {
    // Tests run under Node's export conditions, which select router-core's server build.
    alias: {
      "@tanstack/router-core/isServer": "@tanstack/router-core/dist/esm/isServer/client.js",
      // Nitro UI's renderer needs the native runtime; unit tests render through a plain stand-in.
      "nitro-ui-renderer": new URL("test/stubs/nitro-ui-renderer.tsx", import.meta.url).pathname,
      // The UI components import nitro-core, which needs the native runtime too.
      "nitro-core": new URL("test/stubs/nitro-core.ts", import.meta.url).pathname,
      "nitro-ui-core": new URL("test/stubs/nitro-ui-core.ts", import.meta.url).pathname,
      // @tanstack/oracles registers its tests through `vitest`; route it to the runner vp runs.
      vitest: "vite-plus/test",
    },
    // Inlined so the `vitest` alias reaches @tanstack/oracles inside node_modules.
    server: { deps: { inline: ["@tanstack/oracles"] } },
    include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
    typecheck: { enabled: true, include: ["test/types/**/*.test-d.ts"] },
  },
});
