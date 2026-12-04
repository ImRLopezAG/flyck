import { readdirSync } from "node:fs";
import { join, relative } from "node:path";

export type Platform = "ios" | "android";
export const PLATFORMS: readonly Platform[] = ["ios", "android"];

const ROUTE_FILE = /\.(tsx|ts|jsx|js)$/;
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

/** The route id of a route key: `route` is its folder's layout, `index` the folder's index route. */
export const routeIdOf = (key: string) => `/${key.replace(/(^|\/)route$/, "").replace(/(^|\/)index$/, "$1")}`;

/** The file types and tooling read for a route: the shared file, else the iOS one. */
export const representative = (route: ScannedRoute) => route.shared ?? route.ios ?? route.android!;

/** The platforms a route has no file for, when it has neither a shared file nor both variants. */
export const missingPlatforms = (route: ScannedRoute) =>
  route.shared !== undefined ? [] : PLATFORMS.filter((platform) => route[platform] === undefined);

/**
 * Lists the route files under the routes folder, pairing `.ios` and `.android` variants with
 * their shared file. Dot-files and names starting with `ignorePrefix` are skipped, as the
 * generator skips them.
 */
export function scanRoutes(routesDirectory: string, ignorePrefix: string): ScannedRoute[] {
  const routes = new Map<string, ScannedRoute>();
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || (ignorePrefix !== "" && entry.name.startsWith(ignorePrefix))) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        visit(path);
        continue;
      }
      const extension = entry.name.match(ROUTE_FILE)?.[0];
      if (extension === undefined) continue;
      const stem = relative(routesDirectory, path).slice(0, -extension.length).split(/[\\/]/).join("/");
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
