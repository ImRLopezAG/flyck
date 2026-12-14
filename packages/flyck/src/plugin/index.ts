import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Plugin } from "rolldown";
import { createRouteGenerator, type RouteGenerator } from "./generate";
import { parseOptions } from "./options";
import { platformPlugin } from "./platform";
import type { Platform } from "./scan";
import { linkingPlugin } from "./linking";
import { splashPlugin } from "./splash";
import { publicPlugin } from "./public";
import { themePlugin } from "./theme";
import { shippedPackagePlugins } from "./shipped";
import { appEntryPlugin, navigatorsPlugin, queryPlugin, routerEntryPlugin } from "./virtualEntry";
import type { BuildContext } from "./registry";
import { selfContainedBundlePlugin, workspaceSourcePlugin } from "./workspaceSource";
import { reactCompilerPlugin } from "./reactCompiler";
import { routeHotPlugin } from "./routeHot";
import { resolveConventions } from "./conventions";

export type { RouterPluginOptions } from "./options";
export {
  contributeFooter,
  contributeLinking,
  declareOptionKeys,
  injectRegistration,
  // What each package declared for this build, so a package can test its own declaration.
  optionDeclarations,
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
export { PUBLIC_DIRECTORY, ensurePublicDirectory, publicAsset, requirePublicDirectory } from "./public";
// tasks — end

// suffix files — begin
export {
  SUFFIX_KINDS,
  checkUniqueIds,
  findForbiddenImport,
  scanSuffixFiles,
  standaloneError,
  suffixFileId,
  suffixKindOf,
  type StandaloneRules,
  type SuffixFile,
  type SuffixKind,
} from "./suffixFiles";
export { scaffoldSuffixFile, suffixFilesPlugin, type SuffixPluginOptions } from "./standalone";
// suffix files — end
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

/**
 * Generates the route tree on the first build and again whenever a route file changes. A rebuild
 * in watch mode starts with buildStart too, but the tree is already current: watchChange has
 * regenerated it for any route file that changed, and other files don't affect it.
 */
function routeTreePlugin(generator: RouteGenerator): Plugin {
  let current = false;
  return {
    name: "flyck:route-tree",
    async buildStart() {
      if (!current) await generator.run();
      current = true;
      this.addWatchFile(generator.routesDirectory);
    },
    async watchChange(id, change) {
      if (!generator.isRouteFile(id)) return;
      try {
        await generator.run({ type: change.event, path: id });
      } catch (error) {
        // A failed run leaves the tree stale, so the next build tries again and reports it.
        current = false;
        throw error;
      }
    },
  };
}

/** The `flyck/plugin` bundler plugin, listed in app.json's `bundler.plugins`. */
export default function flyck(
  context: BuildContext & { mode?: "development" | "production" },
  input?: unknown,
): Plugin[] {
  const options = parseOptions(input);
  // One real path for every part, so a symlinked app root resolves the same tree the bundler reports.
  const root = realpathSync(context.root);
  const build = { ...context, root };
  const generator = createRouteGenerator(root, options, build);
  const plugins = [
    publicPlugin(root),
    clientModePlugin(),
    appEntryPlugin(root, options),
    routerEntryPlugin(root, options, context.platform),
    routeTreePlugin(generator),
    // After the route tree, whose first run at buildStart reads the navigators.
    navigatorsPlugin(() => generator.hasDrawer(), context.mode),
    splashPlugin(root, options.splash),
    themePlugin(root, context.platform, options),
    linkingPlugin(build, options.linking),
    queryPlugin(root),
    // The packages flyck ships with, which need no app.json entry.
    ...shippedPackagePlugins(build, { srcDirectory: options.srcDirectory, routerEntry: options.routerEntry }),
  ];
  // Tooling runs without a platform; it reads the on-disk tree, typed from the shared or iOS files.
  if (context.platform === "ios" || context.platform === "android") {
    plugins.push(platformPlugin(root, options, context.platform as Platform));
  }
  // Both run before NitroUI's React Compiler pass, which comes after every app plugin.
  const compiler = reactCompilerPlugin(root, resolveConventions(root, options).srcDirectory, options.reactCompiler);
  if (compiler !== undefined) plugins.push(compiler);
  // Linked workspace packages never go through the React Compiler, in dev or release. In dev they
  // also compile from source, which must resolve before anything else does, and the dev server
  // never serves a bundle with a leftover import.
  if (context.mode === "development") {
    plugins.unshift(workspaceSourcePlugin(root, "development"), selfContainedBundlePlugin());
    // Route file edits update the running app in place; release bundles never carry the hot runtime.
    plugins.push(routeHotPlugin(root, generator.routesDirectory));
  } else plugins.push(workspaceSourcePlugin(root, "production"));
  return plugins;
}

// auth — begin
export { mergeLinking } from "./registry";
export { linkingPlugin, LINKING, type LinkingPluginOptions } from "./linking";
// auth — end

// inspector catalog — begin
export {
  publishCatalog,
  currentCatalog,
  subscribeCatalog,
  type CatalogRoute,
  type CatalogEnv,
  type DevtoolsCatalog,
} from "./catalog";
// inspector catalog — end
