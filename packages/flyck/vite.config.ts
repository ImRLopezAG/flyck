import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    tsconfig: "tsconfig.build.json",
    outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
    report: false,
    entry: [
      // purchases — begin
      "src/purchases/index.ts",
      // purchases — end
      // telemetry — begin
      "src/telemetry/index.ts",
      // telemetry-adapters — begin
      "src/telemetry/sentry/index.ts",
      "src/telemetry/posthog/index.ts",
      // telemetry-adapters — end
      "src/plugin/telemetry.ts",
      // telemetry — end
      // extensions — begin
      "src/extensions/index.ts",
      "src/extensions/in-tree.ts",
      ...[
        "auth",
        "flags",
        "db",
        "purchases",
        "spotlight",
        "notifications",
        "ui",
        "tasks",
        "theme",
        "i18n",
        "devtools",
        "splash",
        "permissions",
      ].map((name) => `src/${name}/register.ts`),
      // extensions — end
      "src/polyfills.ts",
      "src/index.ts",
      "src/internal.ts",
      "src/plugin/index.ts",
      "src/plugin/auth.ts",
      "src/plugin/activity.ts",
      "src/entry/index.tsx",
      "src/plugin/env/index.ts",
      "src/env.ts",
      // i18n — begin
      "src/plugin/i18n/index.ts",
      "src/i18n/index.ts",
      // i18n — end
      "src/devtools/index.ts",
      "src/testing/index.tsx",
      "src/state/index.ts",
      "src/activity/index.ts",
      "src/ui/index.ts",
      "src/ui/ios/index.ts",
      "src/ui/android/index.ts",
      "src/cli/index.ts",
      // cli-discovery — begin
      "src/cli-kit/index.ts",
      // cli-discovery — end
      // device — begin
      "src/device/index.ts",
      // device — end
      // links — begin
      "src/share/index.ts",
      // links — end
      // tasks — begin
      "src/tasks/index.ts",
      // tasks — end
      // db — begin
      "src/db/index.ts",
      "src/plugin/db.ts",
      // db — end
      // notifications — begin
      "src/notifications/index.ts",
      "src/plugin/notifications.ts",
      // notifications — end
      // permissions — begin
      "src/permissions/index.ts",
      "src/plugin/permissions.ts",
      // permissions — end
      // style — begin
      "src/style/index.ts",
      "src/plugin/tailwind.ts",
      "src/plugin/stylex.ts",
      // style — end
      // auth — begin
      "src/auth/index.ts",
      // auth-adapters — begin
      "src/auth/workos/index.ts",
      "src/auth/better-auth/index.ts",
      "src/auth/oidc/index.ts",
      // auth-adapters — end
      // auth — end
      // forms — begin
      "src/form/index.ts",
      // forms — end
      // flags — begin
      "src/flags/index.ts",
      // flags — end
      // search-indexing — begin
      "src/spotlight/index.ts",
      // search-indexing — end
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
      // Node has the Intl APIs the app bundle polyfills for Hermes.
      "virtual:flyck/i18n/intl": new URL("test/stubs/empty.ts", import.meta.url).pathname,
    },
    include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
    typecheck: { enabled: true, include: ["test/types/**/*.test-d.ts"] },
  },
});
