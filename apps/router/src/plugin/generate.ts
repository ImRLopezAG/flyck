import { readFileSync } from "node:fs";
import { chmod, chown, readFile, rename, stat, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { Generator, getConfig, type GeneratorEvent } from "@tanstack/router-generator";
import { routeTreeFooter } from "./footer";
import { navigatorMap, type NavigatorMap } from "./navigatorMap";
import type { RouterPluginOptions } from "./options";
import { rewriteImports } from "./rewriteImports";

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
  const path = relative(routesDirectory, file)
    .replace(/\.[cm]?[jt]sx?$/, "")
    .split(/[\\/]/)
    .join("/");
  // `route.tsx` is its folder's layout; `index.tsx` is the folder's index route.
  return `/${path.replace(/\/route$/, "").replace(/(^|\/)index$/, "$1")}`;
}

/** Warns about a route file whose `createFileRoute` path no longer matches its location. */
function checkRoutePaths(routesByFile: Map<string, { routeId: string }>) {
  for (const [file, { routeId }] of routesByFile) {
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

export interface RouteGenerator {
  routesDirectory: string;
  generatedRouteTree: string;
  /** Regenerates the tree; with a file event, only what that event changed. */
  run(event?: GeneratorEvent): Promise<void>;
  /** Whether a changed path belongs to the routes folder. */
  isRouteFile(path: string): boolean;
}

/**
 * Wraps TanStack's generator. It never writes route files, because its route-file transform
 * would add `@tanstack/react-router` imports; instead the tree it writes is rewritten to import
 * from nitro-router, gets the `Register` footer, and new empty route files get nitro-router's template.
 */
export function createRouteGenerator(root: string, options: RouterPluginOptions): RouteGenerator {
  const routesDirectory = resolve(root, options.routesDirectory);
  const generatedRouteTree = resolve(root, options.generatedRouteTree);
  let navigators: NavigatorMap = new Map();
  const config = getConfig(
    {
      routesDirectory,
      generatedRouteTree,
      routeFileIgnorePrefix: options.routeFileIgnorePrefix,
      routeTreeFileFooter: () => routeTreeFooter(options.routerEntry, navigators),
    },
    root,
  );
  const fs = {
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
      // The tree goes through a temporary file; rewrite it before it replaces the real one.
      if (resolve(to) === generatedRouteTree) await writeFile(from, rewriteImports(await readFile(from, "utf8")));
      await rename(from, to);
    },
  };
  const createGenerator = () => {
    const generator = new Generator({ config, root, fs, writeRouteFiles: false });
    // Route files import from nitro-router, which the generator always reports as out of date
    // because it expects its own target package; their paths are checked by `checkRoutePaths`.
    const logger = (generator as unknown as { logger: { warn(message: string): void } }).logger;
    const warn = logger.warn.bind(logger);
    logger.warn = (message: string) => {
      if (!message.includes("is out of date")) warn(message);
    };
    return generator;
  };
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
      await generator.run(event);
      const routesByFile = generator.getRoutesByFileMap();
      checkRoutePaths(routesByFile);
      // The navigator map is read from the route files the generator found. A rerun alone does not
      // rewrite an unchanged tree, so a fresh generator writes it with the new footer.
      const next = navigatorMap(routesByFile);
      if (!sameMap(next, navigators)) {
        navigators = next;
        generator = createGenerator();
        await generator.run();
      }
    },
  };
}
