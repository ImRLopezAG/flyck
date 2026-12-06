import { compileIgnorePattern, resolveConventions } from "./conventions";
import { parseLinking, type LinkingPluginOptions } from "./linking";
import { parseLiveActivities, parseWidgets, type WidgetsOptions } from "./activity";
import { parseShortcuts, type StaticShortcut } from "./shortcuts";
import { parseSplash, type SplashOptions } from "./splash";
import { parseAuth, type AuthPluginOptions } from "./auth"; // followups

/** The `nitro-router/plugin` options from app.json, with TanStack's file-routing defaults. */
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
  /** The module exporting `getRouter`, relative to `srcDirectory`. */
  routerEntry: string;
  /** The theme file, relative to `srcDirectory`; detected when unset, off when `false`. */
  themeEntry?: string | false | undefined;
  /** The flag declaration, relative to `srcDirectory`; detected when unset, off when `false`. */
  flagsEntry?: string | false | undefined;
  /** The folder of background task files, relative to `srcDirectory`; off when `false`. */
  tasksDirectory?: string | false | undefined;
  /** What the other platform gets for a route that exists on one platform only. */
  platformRoutes: "notFound" | "error";
  /** Serves the devtools panel during development. */
  devtools: boolean | { port?: number };
  /** The cold-start splash: the static launch layer and an optional intro. */
  splash?: SplashOptions | undefined;
  /** URL schemes and associated domains that open the app; `nitro-router setup` writes them natively. */
  linking?: LinkingPluginOptions | undefined;
  /** Static home-screen shortcuts; `nitro-router setup` writes them natively. */
  shortcuts?: StaticShortcut[] | undefined;
  /** The App Group the app shares with its widgets; `nitro-router setup` writes it natively. */
  widgets?: WidgetsOptions | undefined;
  /** Whether the app runs Live Activities (iOS) and Live Updates (Android). */
  liveActivities?: boolean | undefined;
  /** Whether the app runs several windows (iPadOS scenes); `setup` turns on multiple scenes. */
  multiWindow?: boolean | undefined;
  // followups — begin
  /** The login callback URL: it never routes, from the very first launch (R195). */
  auth?: AuthPluginOptions | undefined;
  // followups — end
}

export const defaultOptions: RouterPluginOptions = {
  srcDirectory: "src",
  routesDirectory: "routes",
  generatedRouteTree: "routeTree.gen.ts",
  routeFileIgnorePrefix: "-",
  routerEntry: "./router.tsx",
  platformRoutes: "notFound",
  devtools: false,
};

/**
 * The absolute path of the module exporting `getRouter`. `routerEntry` is relative to
 * `srcDirectory`, so the defaults resolve to `<root>/src/router.tsx`.
 */
export function resolveRouterEntry(
  root: string,
  options: { routerEntry?: string | undefined; srcDirectory?: string | undefined },
): string {
  return resolveConventions(root, options).routerEntry;
}

const stringKeys = [
  "srcDirectory",
  "routesDirectory",
  "generatedRouteTree",
  "routeFileIgnorePrefix",
  "routerEntry",
] as const;
const optionalPathKeys = ["themeEntry", "flagsEntry", "tasksDirectory"] as const;

/** Validates the JSON options listed with the plugin in app.json and fills in defaults. */
export function parseOptions(input: unknown): RouterPluginOptions {
  if (input === undefined || input === null) return { ...defaultOptions };
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new Error("nitro-router/plugin options must be an object.");
  }
  const options = { ...defaultOptions };
  for (const [key, value] of Object.entries(input)) {
    if ((stringKeys as readonly string[]).includes(key)) {
      if (typeof value !== "string" || value === "") {
        throw new Error(`nitro-router/plugin option "${key}" must be a non-empty string.`);
      }
      options[key as (typeof stringKeys)[number]] = value;
    } else if ((optionalPathKeys as readonly string[]).includes(key)) {
      if (value !== false && (typeof value !== "string" || value === "")) {
        throw new Error(`nitro-router/plugin option "${key}" must be a non-empty string or false.`);
      }
      options[key as (typeof optionalPathKeys)[number]] = value as string | false;
    } else if (key === "routeFileIgnorePattern") {
      if (typeof value !== "string" || value === "") {
        throw new Error(`nitro-router/plugin option "routeFileIgnorePattern" must be a non-empty string.`);
      }
      compileIgnorePattern(value);
      options.routeFileIgnorePattern = value;
    } else if (key === "platformRoutes") {
      if (value !== "notFound" && value !== "error") {
        throw new Error(`nitro-router/plugin option "platformRoutes" must be "notFound" or "error".`);
      }
      options.platformRoutes = value;
    } else if (key === "devtools") {
      const valid =
        typeof value === "boolean" || (typeof value === "object" && value !== null && !Array.isArray(value));
      if (!valid) throw new Error(`nitro-router/plugin option "devtools" must be true, false or { port }.`);
      options.devtools = value as RouterPluginOptions["devtools"];
    } else if (key === "splash") {
      options.splash = parseSplash(value);
    } else if (key === "linking") {
      options.linking = parseLinking(value);
    } else if (key === "shortcuts") {
      options.shortcuts = parseShortcuts(value);
    } else if (key === "widgets") {
      options.widgets = parseWidgets(value);
    } else if (key === "liveActivities") {
      options.liveActivities = parseLiveActivities(value);
    } else if (key === "multiWindow") {
      if (typeof value !== "boolean")
        throw new Error(`nitro-router/plugin option "multiWindow" must be true or false.`);
      options.multiWindow = value;
      // followups — begin
    } else if (key === "auth") {
      options.auth = parseAuth(value);
      // followups — end
    } else {
      throw new Error(`Unknown nitro-router/plugin option "${key}".`);
    }
  }
  return options;
}
