import { dirname, join } from "node:path";
import type { Plugin } from "rolldown";
import { devtoolsPlugin, type DevtoolsPluginContext } from "./devtools";
import { builtInFeaturePlugins } from "./features";
import { createRouteGenerator } from "./generate";
import { parseOptions } from "./options";
import { platformPlugin } from "./platform";
import type { Platform } from "./scan";
import { linkingPlugin } from "./linking";
import { splashPlugin } from "./splash";
import { themePlugin } from "./theme";
import { shippedPackagePlugins } from "./shipped";
import { queryPlugin, routerEntryPlugin } from "./virtualEntry";
import type { BuildContext } from "./registry";

export type { RouterPluginOptions } from "./options";
export {
  contributeFooter,
  contributeLinking,
  declareOptionKeys,
  injectRegistration,
  type BuildContext,
  type FooterContribution,
  type FooterLines,
  type FooterTree,
  type InjectRegistrationOptions,
  type LinkingContribution,
} from "./registry";
// Build-time helpers the shipped packages' plugins read, such as `@flyck/style`'s theme colours.
export { readSrcDirectory } from "./conventions";
// tasks — begin
export { readRouterPluginEntry, resolveConventions, type ConventionOptions } from "./conventions";
export { posixRelative } from "./paths";
// tasks — end
// env — begin
export { publishCatalog } from "./devtools/catalog";
// env — end
export { THEME_COLOR_NAMES, themeColorVariable, themePreamble } from "../theme/preamble";

const IS_SERVER = "@tanstack/router-core/isServer";

/**
 * Router-core picks its server build under `node`, `bun` or `worker` conditions and its
 * development build leaves `isServer` undefined, so a navigate could do nothing. Nitro UI apps are
 * always clients, so the module always resolves to the client build.
 */
function clientModePlugin(): Plugin {
  return {
    name: "flyck:client-mode",
    async resolveId(source, importer) {
      if (source !== IS_SERVER) return null;
      const manifest = await this.resolve("@tanstack/router-core/package.json", importer, { skipSelf: true });
      if (manifest === null) return null;
      return join(dirname(manifest.id), "dist/esm/isServer/client.js");
    },
  };
}

/** Generates the route tree on build start and again whenever a route file changes. */
function routeTreePlugin(context: BuildContext, options: ReturnType<typeof parseOptions>): Plugin {
  const generator = createRouteGenerator(context.root, options, context);
  return {
    name: "flyck:route-tree",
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

/** The `flyck/plugin` bundler plugin, listed in app.json's `bundler.plugins`. */
export default function flyck(context: DevtoolsPluginContext, input?: unknown): Plugin[] {
  const options = parseOptions(input);
  const plugins = [
    clientModePlugin(),
    routerEntryPlugin(context.root, options),
    routeTreePlugin(context, options),
    splashPlugin(context.root, options.splash),
    themePlugin(context.root, context.platform, options),
    linkingPlugin(context, options.linking),
    queryPlugin(context.root),
    // Features not yet in their own packages, registered the way a package's plugin registers.
    ...builtInFeaturePlugins(context, options),
    // The packages flyck ships with, which need no app.json entry.
    ...shippedPackagePlugins(context, { srcDirectory: options.srcDirectory, routerEntry: options.routerEntry }),
  ];
  // Tooling runs without a platform; it reads the on-disk tree, typed from the shared or iOS files.
  if (context.platform === "ios" || context.platform === "android") {
    plugins.push(platformPlugin(context.root, options, context.platform as Platform));
  }
  if (options.devtools) plugins.push(devtoolsPlugin(context, options.devtools === true ? {} : options.devtools));
  return plugins;
}

// auth — begin
export { mergeLinking } from "./registry";
export { linkingPlugin, LINKING, type LinkingPluginOptions } from "./linking";
// auth — end
