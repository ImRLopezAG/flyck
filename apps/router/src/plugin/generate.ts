import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { chmod, chown, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { Generator, getConfig, type Config, type GeneratorEvent } from "@tanstack/router-generator";
import { routeTreeFooter, type VariantChecks } from "./footer";
import { navigatorMap, type NavigatorMap } from "./navigatorMap";
import type { RouterPluginOptions } from "./options";
import { checkPlatformRoutes, variantCheckLines } from "./platform";
import { rewriteImports } from "./rewriteImports";
import { representative, routeIdOf, scanRoutes, scanSlots, type ScannedRoute } from "./scan";
import { checkSlots, generateSlots, type GeneratedSlot } from "./slots";

/** The file a new, empty route file is filled with: a route importing from nitro-router. */
export function routeTemplate(routeId: string): string {
  return [
    `import { createFileRoute } from "nitro-router";`,
    ``,
    `export const Route = createFileRoute(${JSON.stringify(routeId)})({`,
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
  const key = relative(routesDirectory, file)
    .replace(/\.[cm]?[jt]sx?$/, "")
    .replace(/\.(ios|android)$/, "")
    .split(/[\\/]/)
    .join("/");
  return routeIdOf(key);
}

/** Warns about a route file whose `createFileRoute` path no longer matches its location. */
function checkRoutePaths(files: Iterable<[file: string, routeId: string]>) {
  for (const [file, routeId] of files) {
    if (routeId === "/__root") continue;
    const code = readFileSync(file, "utf8");
    const path = code.match(/createFileRoute\(\s*(["'`])(.*?)\1/)?.[2];
    if (path !== undefined && path !== routeId) {
      console.warn(`${file}: createFileRoute("${path}") should be createFileRoute("${routeId}") for its location.`);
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

/**
 * Writes the folder the generator scans: one file per route, with `.ios` and `.android`
 * variants collapsed onto their shared name, so TanStack's file naming never reads a platform
 * suffix as a path segment. Only changed files are rewritten, and stale ones are removed.
 */
export function syncMirror(mirror: string, routes: readonly ScannedRoute[]) {
  const wanted = new Map(routes.map((route) => [join(mirror, `${route.key}${route.extension}`), route]));
  const existing: string[] = [];
  const list = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) list(path);
      else existing.push(path);
    }
  };
  mkdirSync(mirror, { recursive: true });
  list(mirror);
  for (const path of existing) if (!wanted.has(path)) rmSync(path);
  for (const [path, route] of wanted) {
    writeIfChanged(path, readFileSync(representative(route), "utf8"));
  }
}

/** Rewrites the tree's imports of the scanned folder to the routes folder, without extensions. */
export function importsFromRoutes(treeDirectory: string, mirror: string, routesDirectory: string) {
  const posix = (path: string) => path.split(/[\\/]/).join("/");
  const scanned = posix(relative(treeDirectory, mirror));
  const real = posix(relative(treeDirectory, routesDirectory));
  const prefix = new RegExp(`(["'])(?:\\./)?${scanned.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/`, "g");
  return (code: string) => code.replace(prefix, (_match, quote: string) => `${quote}./${real}/`);
}

/**
 * The fs the generator writes through. The tree goes through a temporary file, so `rewrite`
 * runs on it before it replaces the real one.
 */
export function generatorFs(tree: string, rewrite: (code: string) => string) {
  return {
    stat: (path: string) => stat(path, { bigint: true }) as never,
    chmod,
    chown,
    writeFile: (path: string, content: string) => writeFile(path, content),
    async readFile(path: string) {
      try {
        const [fileContent, info] = await Promise.all([readFile(path, "utf8"), stat(path, { bigint: true })]);
        return { fileContent, stat: { mtimeMs: info.mtimeMs } };
      } catch {
        return "file-not-existing" as const;
      }
    },
    async rename(from: string, to: string) {
      if (resolve(to) === tree) await writeFile(from, rewrite(await readFile(from, "utf8")));
      await rename(from, to);
    },
  };
}

/**
 * TanStack's generator, without its "out of date" warnings: route files import from
 * nitro-router, which it always reports as out of date because it expects its own package.
 */
export function quietGenerator(config: Config, root: string, fs: ReturnType<typeof generatorFs>) {
  const generator = new Generator({ config, root, fs, writeRouteFiles: false });
  const logger = (generator as unknown as { logger: { warn(message: string): void } }).logger;
  const warn = logger.warn.bind(logger);
  logger.warn = (message: string) => {
    if (!message.includes("is out of date")) warn(message);
  };
  return generator;
}

/** Writes `text` to `path` only when it differs, so watchers see no change otherwise. */
export function writeIfChanged(path: string, text: string) {
  let current: string | undefined;
  try {
    current = readFileSync(path, "utf8");
  } catch {}
  if (current === text) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export interface RouteGenerator {
  routesDirectory: string;
  generatedRouteTree: string;
  /** Regenerates the tree; a file event that creates an empty route file scaffolds it first. */
  run(event?: GeneratorEvent): Promise<void>;
  /** Whether a changed path belongs to the routes folder. */
  isRouteFile(path: string): boolean;
}

/**
 * Wraps TanStack's generator. It never writes route files, because its route-file transform
 * would add `@tanstack/react-router` imports; instead the tree it writes is rewritten to import
 * from nitro-router, gets the `Register` footer, and new empty route files get nitro-router's template.
 *
 * The generator scans a mirror of the routes folder with platform variants collapsed, and the
 * tree's imports point back at the routes folder without extensions, so each platform's build
 * resolves its own `.ios` or `.android` file.
 */
export function createRouteGenerator(root: string, options: RouterPluginOptions): RouteGenerator {
  const routesDirectory = resolve(root, options.routesDirectory);
  const generatedRouteTree = resolve(root, options.generatedRouteTree);
  const treeDirectory = dirname(generatedRouteTree);
  const mirror = resolve(root, "node_modules/.cache/nitro-router/routes");
  const pointAtRoutes = importsFromRoutes(treeDirectory, mirror, routesDirectory);
  let navigators: NavigatorMap = new Map();
  let variants: VariantChecks = { imports: [], members: [] };
  let slots: string[] = [];
  const config = getConfig(
    {
      routesDirectory: mirror,
      generatedRouteTree,
      routeFileIgnorePrefix: options.routeFileIgnorePrefix,
      // Without TanStack's `@ts-nocheck`, a disagreement between platform variants is a type error.
      routeTreeFileHeader: ["/* eslint-disable */", "// noinspection JSUnusedGlobalSymbols"],
      routeTreeFileFooter: () => routeTreeFooter(options.routerEntry, navigators, variants, slots),
    },
    root,
  );
  const fs = generatorFs(generatedRouteTree, (code) => pointAtRoutes(rewriteImports(code)));
  const createGenerator = () => quietGenerator(config, root, fs);
  let generator = createGenerator();

  async function scaffold(path: string) {
    const content = await readFile(path, "utf8").catch(() => undefined);
    if (content === undefined || content.trim() !== "") return false;
    // The root route is created with createRootRoute, which this template does not cover.
    if (fileRouteId(routesDirectory, path) === "/__root") return false;
    await writeFile(path, routeTemplate(fileRouteId(routesDirectory, path)));
    return true;
  }

  return {
    routesDirectory,
    generatedRouteTree,
    isRouteFile(path) {
      const inside = relative(routesDirectory, resolve(path));
      return inside !== "" && !inside.startsWith("..") && !isAbsolute(inside);
    },
    async run(event) {
      if (event?.type === "create") await scaffold(event.path);
      const routes = scanRoutes(routesDirectory, options.routeFileIgnorePrefix);
      checkPlatformRoutes(routes, routesDirectory, options.platformRoutes);
      const scannedSlots = scanSlots(routesDirectory, options.routeFileIgnorePrefix);
      checkSlots(scannedSlots, routesDirectory);
      const nextSlots = slotLines(await generateSlots(root, scannedSlots));
      syncMirror(mirror, routes);
      await generator.run();
      // The generator names routes by the mirror's files; map them back to the route files.
      const byMirrorFile = new Map(routes.map((route) => [join(mirror, `${route.key}${route.extension}`), route]));
      const routeFiles = new Map<string, { routeId: string }>();
      const checked: [string, string][] = [];
      for (const [file, { routeId }] of generator.getRoutesByFileMap()) {
        const route = byMirrorFile.get(resolve(file));
        if (route === undefined) continue;
        routeFiles.set(representative(route), { routeId });
        for (const variant of [route.shared, route.ios, route.android]) {
          if (variant !== undefined) checked.push([variant, routeId]);
        }
      }
      checkRoutePaths(checked);
      // The navigator map is read from the route files. A rerun alone does not rewrite an
      // unchanged tree, so a fresh generator writes it with the new footer.
      const nextNavigators = navigatorMap(routeFiles);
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
