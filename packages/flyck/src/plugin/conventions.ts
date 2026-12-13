import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { posixRelative } from "./paths";

/** The convention path options, as app.json gives them, before resolution. */
export interface ConventionOptions {
  srcDirectory?: string | undefined;
  routesDirectory?: string | undefined;
  generatedRouteTree?: string | undefined;
  routerEntry?: string | undefined;
  themeEntry?: string | false | undefined;
  flagsEntry?: string | false | undefined;
  tasksDirectory?: string | false | undefined;
  routeFileIgnorePattern?: string | undefined;
}

/** Every convention path as an absolute path, resolved once from the plugin options. */
export interface ConventionPaths {
  root: string;
  srcDirectory: string;
  routesDirectory: string;
  generatedRouteTree: string;
  routerEntry: string;
  /** The theme file, or undefined when the app has none or detection is off. */
  themeEntry(): string | undefined;
  /** The flag declaration, or undefined when the app has none or detection is off. */
  flagsEntry(): string | undefined;
  /** The tasks folder, or undefined when detection is off. It may not exist. */
  tasksDirectory: string | undefined;
  /** `routeFileIgnorePattern`, compiled once. */
  ignorePattern: RegExp | undefined;
  /** True for a path under the routes folder that `routeFileIgnorePattern` keeps out of the tree. */
  isIgnored: (path: string) => boolean;
}

const SCRIPT_EXTENSIONS = [".ts", ".tsx"];

/** Compiles `routeFileIgnorePattern`, failing with the option's name when it is not a regex. */
export function compileIgnorePattern(pattern: string | undefined): RegExp | undefined {
  if (pattern === undefined) return undefined;
  try {
    return new RegExp(pattern);
  } catch (error) {
    throw new Error(
      `flyck/plugin option "routeFileIgnorePattern" is not a valid regular expression: ${(error as Error).message}`,
    );
  }
}

/**
 * An `*Entry` file: detected with either extension when unset, required to exist when set, and
 * off when `false`.
 */
function entryFile(srcDirectory: string, option: string | false | undefined, name: string, base: string) {
  if (option === false) return () => undefined;
  if (option === undefined) {
    return () => SCRIPT_EXTENSIONS.map((extension) => join(srcDirectory, base + extension)).find(existsSync);
  }
  const file = resolve(srcDirectory, option);
  return () => {
    if (!existsSync(file)) {
      throw new Error(`flyck/plugin option "${name}" names ${file}, which does not exist.`);
    }
    return file;
  };
}

/**
 * `src/router.ts`, or `src/router.tsx` when only that exists. A router file has no JSX, so `.ts` is
 * the convention, and the path it names when neither exists yet.
 */
function defaultRouterEntry(srcDirectory: string): string {
  const tsx = join(srcDirectory, "router.tsx");
  return !existsSync(join(srcDirectory, "router.ts")) && existsSync(tsx) ? tsx : join(srcDirectory, "router.ts");
}

/** Resolves every convention path from `srcDirectory`, which resolves from the app root. */
export function resolveConventions(root: string, options: ConventionOptions = {}): ConventionPaths {
  const srcDirectory = resolve(root, options.srcDirectory ?? "src");
  const routesDirectory = resolve(srcDirectory, options.routesDirectory ?? "routes");
  const ignorePattern = compileIgnorePattern(options.routeFileIgnorePattern);
  let tasksDirectory: string | undefined;
  if (options.tasksDirectory !== false) {
    tasksDirectory = resolve(srcDirectory, options.tasksDirectory ?? "tasks");
    if (options.tasksDirectory !== undefined && !existsSync(tasksDirectory)) {
      throw new Error(`flyck/plugin option "tasksDirectory" names ${tasksDirectory}, which does not exist.`);
    }
  }
  return {
    root,
    srcDirectory,
    routesDirectory,
    generatedRouteTree: resolve(srcDirectory, options.generatedRouteTree ?? "routeTree.gen.ts"),
    routerEntry:
      options.routerEntry === undefined ? defaultRouterEntry(srcDirectory) : resolve(srcDirectory, options.routerEntry),
    themeEntry: entryFile(srcDirectory, options.themeEntry, "themeEntry", "theme"),
    flagsEntry: entryFile(srcDirectory, options.flagsEntry, "flagsEntry", "flags"),
    tasksDirectory,
    ignorePattern,
    isIgnored(path) {
      if (ignorePattern === undefined) return false;
      const inside = posixRelative(routesDirectory, resolve(path));
      if (inside === "" || inside.startsWith("../") || isAbsolute(inside)) return false;
      return ignorePattern.test(inside);
    },
  };
}

const ROUTER_PLUGIN = "flyck/plugin";

/**
 * The `flyck/plugin` entry's options from app.json, for the plugins listed separately
 * (env, tailwind, i18n) that resolve their paths from the same `srcDirectory`.
 */
export function readRouterPluginEntry(root: string): Record<string, unknown> | undefined {
  const file = join(root, "app.json");
  if (!existsSync(file)) return undefined;
  const app = JSON.parse(readFileSync(file, "utf8")) as { bundler?: { plugins?: unknown[] } };
  for (const entry of app.bundler?.plugins ?? []) {
    if (Array.isArray(entry) && entry[0] === ROUTER_PLUGIN) {
      return typeof entry[1] === "object" && entry[1] !== null ? (entry[1] as Record<string, unknown>) : {};
    }
    if (entry === ROUTER_PLUGIN) return {};
  }
  return undefined;
}

/** The app's `srcDirectory` as an absolute path, read from app.json's flyck/plugin entry. */
export function readSrcDirectory(root: string): string {
  const value = readRouterPluginEntry(root)?.srcDirectory;
  return resolve(root, typeof value === "string" && value !== "" ? value : "src");
}
