import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import type { Plugin } from "rolldown";
import { resolveConventions } from "./conventions";
import { posixRelative } from "./paths";
import { expandAlias, readTsconfigPaths } from "./tsconfigPaths";
import { readNavigator } from "./navigatorMap";
import type { RouterPluginOptions } from "./options";
import { isLazyKey, missingPlatforms, PLATFORMS, routeIdOf, type Platform, type ScannedRoute } from "./scan";

/**
 * Fails generation for what the route tree cannot express: a one-platform route under
 * `platformRoutes: 'error'`, and variants that render different navigators.
 */
export function checkPlatformRoutes(
  routes: readonly ScannedRoute[],
  routesDirectory: string,
  platformRoutes: RouterPluginOptions["platformRoutes"],
) {
  const eagerIds = new Set(routes.filter((route) => !isLazyKey(route.key)).map((route) => routeIdOf(route.key)));
  for (const route of routes) {
    const missing = missingPlatforms(route);
    // A generated virtual route would otherwise have no component or notFound guard on one platform.
    if (missing.length && isLazyKey(route.key) && !eagerIds.has(routeIdOf(route.key))) {
      throw new Error(
        `${route.key} needs a route file or a lazy screen for ${missing.join(" and ")}. Add a shared route or both lazy variants.`,
      );
    }
    if (missing.length > 0 && platformRoutes === "error" && !isLazyKey(route.key)) {
      const present = posixRelative(routesDirectory, (route.ios ?? route.android)!);
      const fixes = missing.map((platform) => `${route.key}.${platform}${route.extension}`);
      throw new Error(
        `${present} exists on one platform only. Add ${fixes.join(" or ")}, add a shared ` +
          `${route.key}${route.extension}, or set the flyck/plugin option platformRoutes to "notFound".`,
      );
    }
    if (route.ios !== undefined && route.android !== undefined) {
      if (readNavigator(route.ios) !== readNavigator(route.android)) {
        throw new Error(
          `${posixRelative(routesDirectory, route.ios)} and ${posixRelative(routesDirectory, route.android)} ` +
            `must use the same navigator.`,
        );
      }
    }
  }
}

/** A type name from a route key: `notes/$id` becomes `NotesId`. */
function typeName(key: string) {
  const name = key
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part !== "")
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join("");
  return /^[0-9]/.test(name) ? `R${name}` : name || "Index";
}

/**
 * Footer lines asserting that each route's iOS and Android files agree on path, params and
 * search: a disagreement is a type error at the route's line in the generated tree.
 */
export function variantCheckLines(routes: readonly ScannedRoute[], treeDirectory: string) {
  // A `.lazy` file carries components only; its route's own variants are the ones checked.
  const paired = routes.filter(
    (route) => route.ios !== undefined && route.android !== undefined && !isLazyKey(route.key),
  );
  if (paired.length === 0) return { imports: [], members: [] };
  const used = new Set<string>();
  const imports: string[] = [];
  const members: string[] = [];
  for (const route of paired) {
    let name = typeName(route.key);
    while (used.has(name)) name = `${name}_`;
    used.add(name);
    const names = PLATFORMS.map((platform) => {
      const variable = `${name}${platform === "ios" ? "Ios" : "Android"}Variant`;
      const path = posixRelative(treeDirectory, route[platform]!).replace(/\.[cm]?[jt]sx?$/, "");
      imports.push(`import type { Route as ${variable} } from './${path}'`);
      return variable;
    });
    members.push(`    '${routeIdOf(route.key)}': VariantsAgree<typeof ${names[0]}, typeof ${names[1]}>`);
  }
  return { imports, members };
}

const VIRTUAL_TREE = "\0flyck:route-tree";
const MISSING_ROUTE = "\0flyck:missing-route:";
const HAS_EXTENSION = /\.(tsx|ts|jsx|js|mjs|cjs|json)$/;
// `from` clauses, dynamic imports and side-effect imports such as the options prelude.
const RELATIVE_IMPORT = /(\bfrom\s*|\bimport\s*\(\s*|^import\s+)(["'])(\.{1,2}\/[^"']+)\2/gm;
const stripExtension = (path: string) => path.replace(/\.[cm]?[jt]sx?$/, "");

/**
 * Resolves `.ios` and `.android` files for every app import, serves the platform's route tree
 * as a virtual module so the on-disk tree is never bundled, and gives a route that exists on
 * the other platform only a route that throws `notFound()`.
 */
export function platformPlugin(root: string, options: RouterPluginOptions, platform: Platform): Plugin {
  // The bundler reports real paths, so compare against the app root's real path.
  const appRoot = realpathSync(root);
  const paths = resolveConventions(appRoot, options);
  const { routesDirectory } = paths;
  const treePath = paths.generatedRouteTree;
  const aliases = readTsconfigPaths(appRoot);
  const other = PLATFORMS.find((candidate) => candidate !== platform)!;
  const onOtherPlatformOnly = (stem: string) =>
    [".tsx", ".ts", ".jsx", ".js"].some((extension) => existsSync(`${stem}.${other}${extension}`));
  /** A route file that exists on the other platform only; ignored files are ordinary modules. */
  const isOtherPlatformRoute = (target: string) =>
    !relative(routesDirectory, target).startsWith("..") && !paths.isIgnored(target) && onOtherPlatformOnly(target);
  return {
    name: "flyck:platform",
    async resolveId(source, importer) {
      if (importer === undefined || source.startsWith("\0")) return null;
      const from = (importer === VIRTUAL_TREE ? treePath : importer).replaceAll("\\", "/");
      // App files, and the slot trees generated into the cache, resolve platform suffixes.
      const generated = from.includes("/node_modules/.cache/flyck/");
      if (from.startsWith("\0") || (from.includes("/node_modules/") && !generated)) return null;
      if (!source.startsWith(".") && !isAbsolute(source)) {
        // Only tsconfig `paths` aliases are retried; bare package imports never are.
        const targets = expandAlias(aliases, source);
        if (targets === undefined) return null;
        // TypeScript tries the targets in order; each target's platform file wins over its shared file.
        for (const target of targets) {
          const extension = HAS_EXTENSION.exec(target)?.[0] ?? "";
          const stem = target.slice(0, target.length - extension.length);
          const variant = await this.resolve(`${stem}.${platform}${extension}`, from, { skipSelf: true });
          if (variant !== null) return variant;
          const shared = await this.resolve(target, from, { skipSelf: true });
          if (shared !== null) return shared;
        }
        const route = targets.find((target) => isOtherPlatformRoute(stripExtension(target)));
        if (route !== undefined) return `${MISSING_ROUTE}${posixRelative(routesDirectory, stripExtension(route))}`;
        return null;
      }
      const target = resolve(dirname(from), source);
      if (stripExtension(target) === stripExtension(treePath)) return VIRTUAL_TREE;
      if (HAS_EXTENSION.test(source)) return null;
      const variant = await this.resolve(`${target}.${platform}`, from, { skipSelf: true });
      if (variant !== null) return variant;
      if (isOtherPlatformRoute(target)) {
        const shared = await this.resolve(target, from, { skipSelf: true });
        if (shared === null) return `${MISSING_ROUTE}${posixRelative(routesDirectory, target)}`;
      }
      return null;
    },
    load(id) {
      if (id === VIRTUAL_TREE) {
        this.addWatchFile(treePath);
        const code = readFileSync(treePath, "utf8").replace(
          RELATIVE_IMPORT,
          (_match, keyword: string, quote: string, path: string) =>
            // Forward slashes: a Windows path's backslashes would be escapes in the import string.
            `${keyword}${quote}${resolve(dirname(treePath), path).replaceAll("\\", "/")}${quote}`,
        );
        return { code, moduleType: "ts" };
      }
      if (id.startsWith(MISSING_ROUTE)) {
        const key = id.slice(MISSING_ROUTE.length);
        if (isLazyKey(key)) {
          // The route's main file still applies here; only the other platform defers its screen.
          return [
            `import { createLazyFileRoute } from "flyck";`,
            `// ${key} has a .${other} file only, so this platform keeps the route's own options.`,
            `export const Route = createLazyFileRoute(${JSON.stringify(routeIdOf(key))})({});`,
          ].join("\n");
        }
        return [
          `import { createFileRoute, notFound } from "flyck";`,
          `// ${key} has a .${other} file only, so this platform shows the not-found screen.`,
          `export const Route = createFileRoute(${JSON.stringify(routeIdOf(key))})({`,
          `  beforeLoad: () => { throw notFound(); },`,
          `});`,
        ].join("\n");
      }
      return null;
    },
  };
}
