// telemetry — begin
import { telemetryPlugin } from "./telemetry";
// telemetry — end
// flags — begin
import { flagsPlugin } from "./flags";
// flags — end
import { dirname, join } from "node:path";
import type { Plugin } from "rolldown";
import { devtoolsPlugin, type DevtoolsPluginContext } from "./devtools";
import { createRouteGenerator } from "./generate";
import { parseOptions } from "./options";
import { resolveConventions } from "./conventions";
import { platformPlugin } from "./platform";
import type { Platform } from "./scan";
import { linkingPlugin } from "./linking";
import { splashPlugin } from "./splash";
// tasks — begin
import { tasksPlugin } from "./tasks";
// tasks — end
import { themePlugin } from "./theme";
// i18n — begin
import { i18nEntryPlugin } from "./i18n/entry";
// i18n — end
import { platformImportGuard } from "./ui/platformImportGuard";
import { stripPlatformProps } from "./ui/stripPlatformProps";
import { queryPlugin, routerEntryPlugin } from "./virtualEntry";

export type { RouterPluginOptions } from "./options";

const IS_SERVER = "@tanstack/router-core/isServer";

/**
 * Router-core picks its server build under `node`, `bun` or `worker` conditions and its
 * development build leaves `isServer` undefined, so a navigate could do nothing. Nitro UI apps are
 * always clients, so the module always resolves to the client build.
 */
function clientModePlugin(): Plugin {
  return {
    name: "nitro-router:client-mode",
    async resolveId(source, importer) {
      if (source !== IS_SERVER) return null;
      const manifest = await this.resolve("@tanstack/router-core/package.json", importer, { skipSelf: true });
      if (manifest === null) return null;
      return join(dirname(manifest.id), "dist/esm/isServer/client.js");
    },
  };
}

/** Generates the route tree on build start and again whenever a route file changes. */
function routeTreePlugin(root: string, options: ReturnType<typeof parseOptions>): Plugin {
  const generator = createRouteGenerator(root, options);
  return {
    name: "nitro-router:route-tree",
    async buildStart() {
      await generator.run();
      this.addWatchFile(generator.routesDirectory);
    },
    async watchChange(id, change) {
      if (!generator.isRouteFile(id)) return;
      await generator.run({ type: change.event, path: id });
    },
  };
}

/** The `nitro-router/plugin` bundler plugin, listed in app.json's `bundler.plugins`. */
export default function nitroRouter(context: DevtoolsPluginContext, input?: unknown): Plugin[] {
  const options = parseOptions(input);
  const plugins = [
    // telemetry — begin
    telemetryPlugin(context.root, resolveConventions(context.root, options).routesDirectory),
    // telemetry — end
    clientModePlugin(),
    routerEntryPlugin(context.root, options),
    routeTreePlugin(context.root, options),
    splashPlugin(context.root, options.splash),
    themePlugin(context.root, context.platform, options),
    linkingPlugin(options.linking, options.auth),
    queryPlugin(context.root),
    // tasks — begin
    tasksPlugin(context.root, options),
    // tasks — end
    // flags — begin
    flagsPlugin(context.root, options),
    // flags — end
    // i18n — begin
    i18nEntryPlugin(context.root),
    // i18n — end
  ];
  // Tooling runs without a platform; it reads the on-disk tree, typed from the shared or iOS files.
  if (context.platform === "ios" || context.platform === "android") {
    plugins.push(
      platformPlugin(context.root, options, context.platform as Platform),
      stripPlatformProps(context.platform),
      platformImportGuard(context.root, context.platform),
    );
  }
  if (options.devtools) plugins.push(devtoolsPlugin(context, options.devtools === true ? {} : options.devtools));
  return plugins;
}
