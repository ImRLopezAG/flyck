import { compileIgnorePattern, resolveConventions } from "./conventions";
import { parseLinking, type LinkingPluginOptions } from "./linking";
import { parseSplash, type SplashOptions } from "./splash";
// app-icons — begin
import { parseIcon, type IconOptions } from "./icon";
// app-icons — end

/** The `flyck/plugin` options from app.json, with TanStack's file-routing defaults. */
export interface RouterPluginOptions {
  /** The app's source folder, relative to the app root. Every other path resolves from it. */
  srcDirectory: string;
  /** The folder of route files, relative to `srcDirectory`. */
  routesDirectory: string;
  /** The generated route tree file, relative to `srcDirectory`. */
  generatedRouteTree: string;
  /** Files and folders starting with this prefix are not routes. */
  routeFileIgnorePrefix: string;
  /** A regex matched against paths relative to `routesDirectory`; matching files are not routes. */
  routeFileIgnorePattern?: string | undefined;
  /**
   * The module exporting `getRouter`, relative to `srcDirectory`. Defaults to `router.ts`, or
   * `router.tsx` when only that exists. It is also the app's entry: flyck serves the bundle entry
   * that loads it, so an app has no `index.tsx`.
   */
  routerEntry?: string | undefined;
  /** The theme file, relative to `srcDirectory`; detected when unset, off when `false`. */
  themeEntry?: string | false | undefined;
  /** The flag declaration, relative to `srcDirectory`; detected when unset, off when `false`. */
  flagsEntry?: string | false | undefined;
  /** The folder of background task files, relative to `srcDirectory`; off when `false`. */
  tasksDirectory?: string | false | undefined;
  /** What the other platform gets for a route that exists on one platform only. */
  platformRoutes: "notFound" | "error";
  /** The cold-start splash: the static launch layer and an optional intro. */
  splash?: SplashOptions | undefined;
  /** URL schemes and associated domains that open the app; `flyck setup` writes them natively. */
  linking?: LinkingPluginOptions | undefined;
  /** Whether the app runs several windows (iPadOS scenes); `setup` turns on multiple scenes. */
  multiWindow?: boolean | undefined;
  /**
   * The React Compiler for the app's code. On by default (NitroUI's bundler compiles every file
   * outside node_modules); `false` turns it off for the app; `{ exclude }` opts folders or files
   * out, as paths relative to `srcDirectory`. Dev and release builds compile the same files.
   */
  reactCompiler?: ReactCompilerOption | undefined;
  // app-icons — begin
  /** The app icon; `flyck setup` writes the iOS AppIcon set and the Android adaptive icon from it. */
  icon?: IconOptions | undefined;
  // app-icons — end
}

/** The `reactCompiler` option: on, off, or on with some app paths opted out. */
export type ReactCompilerOption = boolean | { exclude?: string[] | undefined };

export const defaultOptions: RouterPluginOptions = {
  srcDirectory: "src",
  routesDirectory: "routes",
  generatedRouteTree: "routeTree.gen.ts",
  routeFileIgnorePrefix: "-",
  platformRoutes: "notFound",
};

/**
 * The absolute path of the module exporting `getRouter`. `routerEntry` is relative to
 * `srcDirectory`, so the defaults resolve to `<root>/src/router.ts`
 * (or `router.tsx` when only that exists).
 */
export function resolveRouterEntry(
  root: string,
  options: { routerEntry?: string | undefined; srcDirectory?: string | undefined },
): string {
  return resolveConventions(root, options).routerEntry;
}

type Parser = (value: unknown, key: string) => unknown;

const nonEmptyString: Parser = (value, key) => {
  if (typeof value !== "string" || value === "") {
    throw new Error(`flyck/plugin option "${key}" must be a non-empty string.`);
  }
  return value;
};
const pathOrFalse: Parser = (value, key) => {
  if (value !== false && (typeof value !== "string" || value === "")) {
    throw new Error(`flyck/plugin option "${key}" must be a non-empty string or false.`);
  }
  return value;
};

/**
 * The core option keys and how each is checked. A key not listed here is an error, so a new core
 * option is one parser here plus its field on `RouterPluginOptions`.
 */
const coreOptions: { [K in keyof RouterPluginOptions]-?: Parser } = {
  srcDirectory: nonEmptyString,
  routesDirectory: nonEmptyString,
  generatedRouteTree: nonEmptyString,
  routeFileIgnorePrefix: nonEmptyString,
  routerEntry: nonEmptyString,
  themeEntry: pathOrFalse,
  flagsEntry: pathOrFalse,
  tasksDirectory: pathOrFalse,
  routeFileIgnorePattern(value) {
    if (typeof value !== "string" || value === "") {
      throw new Error(`flyck/plugin option "routeFileIgnorePattern" must be a non-empty string.`);
    }
    compileIgnorePattern(value);
    return value;
  },
  platformRoutes(value) {
    if (value !== "notFound" && value !== "error") {
      throw new Error(`flyck/plugin option "platformRoutes" must be "notFound" or "error".`);
    }
    return value;
  },
  splash: (value) => parseSplash(value),
  linking: (value) => parseLinking(value),
  multiWindow(value) {
    if (typeof value !== "boolean") throw new Error(`flyck/plugin option "multiWindow" must be true or false.`);
    return value;
  },
  reactCompiler(value) {
    if (typeof value === "boolean") return value;
    const fail = () => {
      throw new Error(
        `flyck/plugin option "reactCompiler" must be true, false or { "exclude": ["path", ...] } (paths relative to srcDirectory).`,
      );
    };
    if (typeof value !== "object" || value === null || Array.isArray(value)) return fail();
    for (const key of Object.keys(value)) if (key !== "exclude") fail();
    const exclude = (value as { exclude?: unknown }).exclude;
    if (
      exclude !== undefined &&
      (!Array.isArray(exclude) || exclude.some((path) => typeof path !== "string" || path === ""))
    )
      fail();
    return value;
  },
  // app-icons — begin
  icon: (value) => parseIcon(value),
  // app-icons — end
};

/** Options that moved to a feature's own app.json entry, and the entry that now takes them. */
const featureOptions: Readonly<Record<string, string>> = {
  auth: "@flyck/auth/plugin",
  shortcuts: "@flyck/activity/plugin",
  widgets: "@flyck/activity/plugin",
  liveActivities: "@flyck/activity/plugin",
};

/** Validates the JSON options listed with the plugin in app.json and fills in defaults. */
export function parseOptions(input: unknown): RouterPluginOptions {
  if (input === undefined || input === null) return { ...defaultOptions };
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new Error("flyck/plugin options must be an object.");
  }
  const options: Record<string, unknown> = { ...defaultOptions };
  for (const [key, value] of Object.entries(input)) {
    const parse = Object.hasOwn(coreOptions, key) ? coreOptions[key as keyof RouterPluginOptions] : undefined;
    if (parse !== undefined) {
      options[key] = parse(value, key);
      continue;
    }
    const entry = Object.hasOwn(featureOptions, key) ? featureOptions[key] : undefined;
    if (entry !== undefined) {
      throw new Error(
        `flyck/plugin option "${key}" belongs to the ${entry} entry: list ["${entry}", { "${key}": ... }] in app.json's bundler.plugins.`,
      );
    }
    throw new Error(`Unknown flyck/plugin option "${key}".`);
  }
  return options as unknown as RouterPluginOptions;
}
