import { readdirSync } from "node:fs";
import { join } from "node:path";
import { posixRelative } from "./paths";
import { suffixKindOf } from "./suffixFiles";

export type Platform = "ios" | "android";
export const PLATFORMS: readonly Platform[] = ["ios", "android"];

const ROUTE_FILE = /\.(tsx|ts|jsx|js)$/;

/**
 * Whether a path inside the routes folder is a route file the scan reads: a script whose folders
 * and name start with neither a dot nor the ignore prefix, and which is not a suffix file. `slots` also admits `@name` slot files.
 */
export function isScannedRouteFile(relativePath: string, ignorePrefix: string, slots = true): boolean {
  // `*.widget.tsx`, `*.notification.tsx` and `*.task.ts` sit among the routes but belong to their packages.
  if (!ROUTE_FILE.test(relativePath) || suffixKindOf(relativePath) !== undefined) return false;
  return relativePath
    .split(/[\\/]/)
    .every(
      (segment) =>
        !segment.startsWith(".") &&
        (ignorePrefix === "" || !segment.startsWith(ignorePrefix)) &&
        (slots || !segment.startsWith("@")),
    );
}
const VARIANT = /\.(ios|android)$/;

/**
 * One route as the generator should see it: the extension-less path under the routes folder,
 * and the files that implement it. A route may have a shared file, platform files, or both.
 */
export interface ScannedRoute {
  /** The path under the routes folder without extension or platform suffix, e.g. `notes/$id`. */
  key: string;
  /** The file extension the generator sees, taken from the first file found. */
  extension: string;
  shared?: string | undefined;
  ios?: string | undefined;
  android?: string | undefined;
}

/** The generator's flat-route separator: a dot that is not escaped as `[.]`. */
const FLAT_SEPARATOR = /(?<!\[)\.(?!\])/;
const routeParts = (key: string) => key.split("/").flatMap((segment) => segment.split(FLAT_SEPARATOR));

/**
 * Whether a route key names a `.lazy` file: the screen code of a route, which the generated tree
 * loads on first use (`notes/$id.lazy` belongs to `notes/$id`). `[lazy]` escapes the suffix.
 */
export function isLazyKey(key: string): boolean {
  const parts = routeParts(key);
  return parts.length > 1 && parts.at(-1) === "lazy";
}

/**
 * The route id of a route key, as the TanStack generator derives it: unescaped dots are path
 * separators (`posts.$id` is `/posts/$id`), a last `route` part is its folder's layout, a last
 * `index` part the folder's index route, and `[x]` escapes resolve to `x`.
 */
export function routeIdOf(key: string): string {
  const parts = routeParts(key);
  // A `.lazy` file holds the deferred half of the route its other part names.
  if (parts.length > 1 && parts.at(-1) === "lazy") parts.pop();
  const last = parts.at(-1);
  if (last === "route") parts.pop();
  else if (last === "index") parts[parts.length - 1] = "";
  return `/${parts.map((part) => part.replace(/\[(.*?)\]/g, "$1")).join("/")}`;
}

/** The file types and tooling read for a route: the shared file, else the iOS one. */
export const representative = (route: ScannedRoute) => route.shared ?? route.ios ?? route.android!;

/** The platforms a route has no file for, when it has neither a shared file nor both variants. */
export const missingPlatforms = (route: ScannedRoute) =>
  route.shared !== undefined ? [] : PLATFORMS.filter((platform) => route[platform] === undefined);

/**
 * Lists the route files under the routes folder, pairing `.ios` and `.android` variants with
 * their shared file. Dot-files, names starting with `ignorePrefix` and paths `isIgnored` matches
 * (`routeFileIgnorePattern`) are skipped, as the generator skips them.
 */
export function scanRoutes(
  routesDirectory: string,
  ignorePrefix: string,
  isIgnored: (path: string) => boolean = () => false,
): ScannedRoute[] {
  const routes = new Map<string, ScannedRoute>();
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || (ignorePrefix !== "" && entry.name.startsWith(ignorePrefix))) continue;
      const path = join(directory, entry.name);
      if (isIgnored(path)) continue;
      if (entry.isDirectory()) {
        // A `@name` folder is a slot with its own route tree, not part of this one.
        if (!entry.name.startsWith("@")) visit(path);
        continue;
      }
      const extension = entry.name.match(ROUTE_FILE)?.[0];
      if (extension === undefined || suffixKindOf(entry.name) !== undefined) continue;
      const stem = posixRelative(routesDirectory, path).slice(0, -extension.length);
      const platform = stem.match(VARIANT)?.[1] as Platform | undefined;
      const key = platform === undefined ? stem : stem.slice(0, -platform.length - 1);
      const route = routes.get(key) ?? { key, extension };
      route[platform ?? "shared"] = path;
      routes.set(key, route);
    }
  };
  visit(routesDirectory);
  return [...routes.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** A `@name` folder: a named slot of the layout in the folder that holds it. */
export interface ScannedSlot {
  name: string;
  /** The layout's route id, `__root__` for the routes folder itself. */
  layoutId: string;
  /** The `@name` folder. */
  directory: string;
  /** The slot's routes, keyed relative to its folder; `default` is not one of them. */
  routes: ScannedRoute[];
  /** What the slot shows when its location matches none of its routes. */
  defaultFile?: string | undefined;
  /** A top-level `$` route matches everything, so the slot is never unmatched. */
  catchAll: boolean;
}

/** Finds every `@name` slot folder under the routes folder. */
export function scanSlots(
  routesDirectory: string,
  ignorePrefix: string,
  isIgnored: (path: string) => boolean = () => false,
): ScannedSlot[] {
  const slots: ScannedSlot[] = [];
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      if (ignorePrefix !== "" && entry.name.startsWith(ignorePrefix)) continue;
      const path = join(directory, entry.name);
      if (isIgnored(path)) continue;
      if (!entry.name.startsWith("@")) {
        visit(path);
        continue;
      }
      const layoutKey = posixRelative(routesDirectory, directory);
      const all = scanRoutes(path, ignorePrefix, isIgnored);
      const fallback = all.find((route) => route.key === "default");
      slots.push({
        name: entry.name.slice(1),
        layoutId: layoutKey === "" ? "__root__" : routeIdOf(layoutKey),
        directory: path,
        routes: all.filter((route) => route !== fallback),
        defaultFile: fallback === undefined ? undefined : representative(fallback),
        catchAll: all.some((route) => route.key === "$"),
      });
    }
  };
  visit(routesDirectory);
  return slots.sort((a, b) => `${a.layoutId}@${a.name}`.localeCompare(`${b.layoutId}@${b.name}`));
}
