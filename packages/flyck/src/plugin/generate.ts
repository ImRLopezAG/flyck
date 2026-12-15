import { readFileSync, rmSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { getConfig, type GeneratorEvent } from "@tanstack/router-generator";
import type { CatalogRoute } from "./catalog";
import { publishCatalog } from "./catalog";
import { importPath, routeTreeFooter, type VariantChecks } from "./footer";
import { generatorFs, importsFromRoutes, quietGenerator, syncMirror, writeIfChanged } from "./generatorFiles";
import { flyckCache, posixRelative, withoutExtension } from "./paths";
import { checkAccessories, navigatorMap, type NavigatorMap } from "./navigatorMap";
import type { RouterPluginOptions } from "./options";
import { resolveConventions } from "./conventions";
import { footerContributions, optionDeclarations, type BuildContext } from "./registry";
import { importPreludeFirst, preludePath, preludeSource } from "./prelude";
import { checkPlatformRoutes, variantCheckLines } from "./platform";
import { rewriteImports } from "./rewriteImports";
import {
  isLazyKey,
  isScannedRouteFile,
  representative,
  routeIdOf,
  scanRoutes,
  scanSlots,
  type ScannedSlot,
} from "./scan";
import { checkSlots, generateSlots, type GeneratedSlot } from "./slots";

/**
 * The file a new, empty route file is filled with: a route importing from flyck. A `.lazy` file
 * gets the deferred half, which holds the screen's components.
 */
export function routeTemplate(routeId: string, lazy = false): string {
  const create = lazy ? "createLazyFileRoute" : "createFileRoute";
  return [
    `import { ${create} } from "flyck";`,
    ``,
    `export const Route = ${create}(${JSON.stringify(routeId)})({`,
    `  component: RouteComponent,`,
    `});`,
    ``,
    `function RouteComponent() {`,
    `  return null;`,
    `}`,
    ``,
  ].join("\n");
}

/** The route id a file's `createFileRoute` call takes, from its path under the routes folder. */
export function fileRouteId(routesDirectory: string, file: string): string {
  return routeIdOf(withoutExtension(posixRelative(routesDirectory, file)));
}

/** Warns about a route file whose `createFileRoute` path no longer matches its location. */
function checkRoutePaths(files: Iterable<[file: string, routeId: string]>) {
  for (const [file, routeId] of files) {
    if (routeId === "/__root") continue;
    const code = readFileSync(file, "utf8");
    const found = code.match(/\b(create(?:Lazy)?FileRoute)\(\s*(["'`])(.*?)\2/);
    const path = found?.[3];
    if (found !== null && path !== undefined && path !== routeId) {
      const create = found[1];
      console.warn(`${file}: ${create}("${path}") should be ${create}("${routeId}") for its location.`);
    }
  }
}

const sameMap = (a: NavigatorMap, b: NavigatorMap) =>
  a.size === b.size && [...a].every(([id, navigator]) => b.get(id) === navigator);
const slotLines = (slots: readonly GeneratedSlot[]) => {
  const byLayout = new Map<string, string[]>();
  for (const slot of slots) {
    const paths = slot.paths.map((path) => `'${path}'`).join(" | ") || "never";
    byLayout.set(slot.layoutId, [...(byLayout.get(slot.layoutId) ?? []), `      ${slot.name}: ${paths}`]);
  }
  return [...byLayout].flatMap(([layout, members]) => [`    '${layout}': {`, ...members, `    }`]);
};
const sameLines = (a: VariantChecks, b: VariantChecks) =>
  a.imports.join("\n") === b.imports.join("\n") && a.members.join("\n") === b.members.join("\n");

export interface RouteGenerator {
  routesDirectory: string;
  generatedRouteTree: string;
  /** Regenerates the tree; a file event that creates an empty route file scaffolds it first. */
  run(event?: GeneratorEvent): Promise<void>;
  /** Whether a changed path belongs to the routes folder. */
  isRouteFile(path: string): boolean;
  /** Whether the last run found a `navigator: "drawer"` layout. */
  hasDrawer(): boolean;
}

/**
 * Wraps TanStack's generator. It never writes route files, because its route-file transform
 * would add `@tanstack/react-router` imports; instead the tree it writes is rewritten to import
 * from flyck, gets the `Register` footer, and new empty route files get flyck's template.
 *
 * The generator scans a mirror of the routes folder with platform variants collapsed, and the
 * tree's imports point back at the routes folder without extensions, so each platform's build
 * resolves its own `.ios` or `.android` file.
 */
/** The routes as the devtools Routes panel lists them: each with its files, navigator and slot. */
function catalogRoutes(
  root: string,
  files: readonly [string, string][],
  navigators: NavigatorMap,
  slots: readonly ScannedSlot[],
): CatalogRoute[] {
  const variantOf = (file: string): keyof CatalogRoute["files"] =>
    /\.ios\.[jt]sx?$/.test(file) ? "ios" : /\.android\.[jt]sx?$/.test(file) ? "android" : "shared";
  const isLazyFile = (file: string) => isLazyKey(withoutExtension(posixRelative(root, file)));
  const byId = new Map<string, CatalogRoute>();
  const add = (id: string, file: string, slot?: string) => {
    const route = byId.get(`${slot ?? ""}:${id}`) ?? { id, files: {} };
    // A `.lazy` file shares its route's id; it is listed beside the route's own files.
    if (isLazyFile(file)) (route.lazyFiles ??= {})[variantOf(file)] = posixRelative(root, file);
    else route.files[variantOf(file)] = posixRelative(root, file);
    const navigator = slot === undefined ? navigators.get(id) : undefined;
    if (navigator !== undefined) route.navigator = navigator;
    if (slot !== undefined) route.slot = slot;
    byId.set(`${slot ?? ""}:${id}`, route);
  };
  for (const [file, id] of files) add(id, file);
  for (const slot of slots) {
    for (const route of slot.routes) {
      for (const file of [route.shared, route.ios, route.android]) {
        if (file !== undefined) add(routeIdOf(route.key), file, slot.name);
      }
    }
  }
  return [...byId.values()].sort((a, b) => (a.slot ?? "").localeCompare(b.slot ?? "") || a.id.localeCompare(b.id));
}

/**
 * `context` picks the build whose registered packages add footer lines; without one, as tooling
 * runs it, the footer has the core lines only.
 */
export function createRouteGenerator(
  root: string,
  options: RouterPluginOptions,
  context?: BuildContext,
): RouteGenerator {
  const paths = resolveConventions(root, options);
  const { routesDirectory, generatedRouteTree } = paths;
  const treeDirectory = dirname(generatedRouteTree);
  const cache = flyckCache(root, context?.platform);
  const mirror = join(cache, "routes");
  const pointAtRoutes = importsFromRoutes(treeDirectory, mirror, routesDirectory);
  let navigators: NavigatorMap = new Map();
  let variants: VariantChecks = { imports: [], members: [] };
  let slots: string[] = [];
  /** A file's import path from the generated tree. */
  const importFromTree = (file: string) => {
    const path = posixRelative(treeDirectory, file);
    return path.startsWith(".") ? path : `./${path}`;
  };
  const themeImport = () => {
    const file = paths.themeEntry();
    return file === undefined ? undefined : importFromTree(file);
  };
  const tree = { importPath: (file: string) => importPath(importFromTree(file)) };
  const prelude = preludePath(generatedRouteTree);
  const preludeImport = importPath(importFromTree(prelude));
  let hasPrelude = false;
  /** Writes the options prelude, or removes it when no package declares anything. */
  const syncPrelude = () => {
    const source = context === undefined ? undefined : preludeSource(optionDeclarations(context, tree));
    if (source === undefined) rmSync(prelude, { force: true });
    else writeIfChanged(prelude, source);
    const changed = hasPrelude !== (source !== undefined);
    hasPrelude = source !== undefined;
    return changed;
  };
  const config = getConfig(
    {
      routesDirectory: mirror,
      generatedRouteTree,
      routeFileIgnorePrefix: options.routeFileIgnorePrefix,
      ...(options.routeFileIgnorePattern === undefined
        ? {}
        : { routeFileIgnorePattern: options.routeFileIgnorePattern }),
      // Without TanStack's `@ts-nocheck`, a disagreement between platform variants is a type error.
      routeTreeFileHeader: ["/* eslint-disable */", "// noinspection JSUnusedGlobalSymbols"],
      routeTreeFileFooter: () =>
        routeTreeFooter(
          importFromTree(paths.routerEntry),
          navigators,
          variants,
          slots,
          themeImport(),
          context === undefined ? [] : footerContributions(context, tree),
        ),
    },
    root,
  );
  const fs = generatorFs(generatedRouteTree, (code) => {
    const rewritten = pointAtRoutes(rewriteImports(code));
    return hasPrelude ? importPreludeFirst(rewritten, preludeImport) : rewritten;
  });
  const createGenerator = () => quietGenerator(config, root, fs);
  let generator = createGenerator();

  async function scaffold(path: string) {
    // Only a new route file of the app's own tree: not a helper, a stylesheet or a slot's file.
    if (!isScannedRouteFile(relative(routesDirectory, resolve(path)), options.routeFileIgnorePrefix, false))
      return false;
    const content = await readFile(path, "utf8").catch(() => undefined);
    if (content === undefined || content.trim() !== "") return false;
    // The root route is created with createRootRoute, which this template does not cover.
    if (fileRouteId(routesDirectory, path) === "/__root") return false;
    const lazy = isLazyKey(withoutExtension(posixRelative(routesDirectory, path)));
    await writeFile(path, routeTemplate(fileRouteId(routesDirectory, path), lazy));
    return true;
  }

  return {
    routesDirectory,
    generatedRouteTree,
    isRouteFile(path) {
      const inside = relative(routesDirectory, resolve(path));
      return (
        inside !== "" &&
        !inside.startsWith("..") &&
        !isAbsolute(inside) &&
        !paths.isIgnored(path) &&
        isScannedRouteFile(inside, options.routeFileIgnorePrefix)
      );
    },
    hasDrawer() {
      return [...navigators.values()].includes("drawer");
    },
    async run(event) {
      if (event?.type === "create") await scaffold(event.path);
      const routes = scanRoutes(routesDirectory, options.routeFileIgnorePrefix, paths.isIgnored);
      checkPlatformRoutes(routes, routesDirectory, options.platformRoutes);
      const scannedSlots = scanSlots(routesDirectory, options.routeFileIgnorePrefix, paths.isIgnored);
      checkSlots(scannedSlots, routesDirectory);
      const nextSlots = slotLines(await generateSlots(root, cache, scannedSlots));
      syncMirror(mirror, routes);
      const preludeChanged = syncPrelude();
      if (preludeChanged) generator = createGenerator();
      await generator.run();
      // The generator names routes by the mirror's files; map them back to the route files.
      const byMirrorFile = new Map(routes.map((route) => [join(mirror, `${route.key}${route.extension}`), route]));
      const routeFiles = new Map<string, { routeId: string }>();
      const checked: [string, string][] = [];
      for (const [file, { routeId }] of generator.getRoutesByFileMap()) {
        const route = byMirrorFile.get(resolve(file));
        if (route === undefined) continue;
        // A `.lazy` file holds components only: navigators and accessories stay in the route file.
        if (!isLazyKey(route.key)) routeFiles.set(representative(route), { routeId });
        for (const variant of [route.shared, route.ios, route.android]) {
          if (variant !== undefined) checked.push([variant, routeId]);
        }
      }
      checkRoutePaths(checked);
      // The navigator map is read from the route files. A rerun alone does not rewrite an
      // unchanged tree, so a fresh generator writes it with the new footer.
      const nextNavigators = navigatorMap(routeFiles);
      checkAccessories(routeFiles, nextNavigators, scannedSlots);
      publishCatalog({ routes: catalogRoutes(root, checked, nextNavigators, scannedSlots) });
      const nextVariants = variantCheckLines(routes, treeDirectory);
      const slotsChanged = nextSlots.join("\n") !== slots.join("\n");
      if (!sameMap(nextNavigators, navigators) || !sameLines(nextVariants, variants) || slotsChanged) {
        navigators = nextNavigators;
        variants = nextVariants;
        slots = nextSlots;
        generator = createGenerator();
        await generator.run();
      }
    },
  };
}
