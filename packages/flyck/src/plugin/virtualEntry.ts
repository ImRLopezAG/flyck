import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { flyckCache } from "./paths";
import type { Plugin } from "rolldown";
import { resolveRouterEntry, type RouterPluginOptions } from "./options";

export const ROUTER_ENTRY = "virtual:flyck/router-entry";
export const SLOTS = "virtual:flyck/slots";

/**
 * Resolves the modules flyck/entry imports: `getRouter` from the app's `routerEntry`, and
 * the generated slot registry.
 */
export function routerEntryPlugin(root: string, options: RouterPluginOptions, platform?: string): Plugin {
  return {
    name: "flyck:router-entry",
    resolveId(source) {
      if (source === SLOTS) return join(flyckCache(root, platform), "slots/index.js");
      return source === ROUTER_ENTRY ? resolveRouterEntry(root, options) : null;
    },
  };
}

export const APP_ENTRY = "\0flyck:app-entry";
const FLYCK_ENTRY = "flyck/entry";
const APP_ENTRY_SOURCE = `import "${FLYCK_ENTRY}";\n`;
/** The file Nitro UI bundles from when app.json names no `entry`. */
export const NITRO_DEFAULT_ENTRY = "src/index.tsx";

/**
 * Whether flyck serves the bundle entry Nitro UI asks for, instead of the file at that path:
 * - the app has no file there (Nitro UI's default `src/index.tsx`, or any missing entry), or
 * - app.json's `entry` names the router file, which only exports `getRouter`.
 * An existing entry that is not the router, such as an `index.tsx` importing flyck/entry or a
 * custom entry, is the app's own and bundles unchanged.
 */
export function servesAppEntry(entry: string, routerEntry: string): boolean {
  return entry === routerEntry || !existsSync(entry);
}

/** Whether an app's entry file only imports flyck/entry, so flyck could serve it instead. */
export function isOneLineEntry(file: string): boolean {
  if (!existsSync(file)) return false;
  const code = readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .trim();
  return /^import\s+["']flyck\/entry["'];?$/.test(code);
}

/**
 * The app's bundle entry. An app writes only `src/router.ts`; Nitro UI still bundles from
 * app.json's `entry` (default `src/index.tsx`), so when that file is missing, or is the router
 * itself, this serves a module that runs flyck/entry. flyck/entry imports the router through
 * `virtual:flyck/router-entry`, so the router never imports the entry back.
 *
 * It resolves only the build's entry (`isEntry` with no importer), which rolldown resolves through
 * plugins before reading the file, in the dev server and in release builds alike.
 */
export function appEntryPlugin(root: string, options: RouterPluginOptions): Plugin {
  const routerEntry = resolveRouterEntry(root, options);
  const manifest = join(root, "package.json");
  return {
    name: "flyck:app-entry",
    async resolveId(source, importer, extra) {
      if (importer === APP_ENTRY && source === FLYCK_ENTRY) {
        // Resolved from the app, as a real index.tsx would, since the virtual module has no folder.
        return this.resolve(source, manifest, { skipSelf: true });
      }
      if (importer !== undefined || !extra.isEntry) return null;
      const entry = resolve(root, source);
      return servesAppEntry(entry, routerEntry) ? APP_ENTRY : null;
    },
    load(id) {
      return id === APP_ENTRY ? { code: APP_ENTRY_SOURCE, moduleSideEffects: true } : null;
    },
  };
}

export const NAVIGATORS = "virtual:flyck/navigators";
const RESOLVED_NAVIGATORS = "\0flyck:navigators";

/**
 * Tells flyck/entry whether the route tree has a `navigator: "drawer"` layout, from the navigator
 * map the route generator reads. `hasDrawer` is a literal, so a release build without one drops the drawer. The dev
 * server always ships it, because a drawer layout added while it runs would not reload this module.
 */
export function navigatorsPlugin(hasDrawer: () => boolean, mode?: "development" | "production"): Plugin {
  return {
    name: "flyck:navigators",
    resolveId(source) {
      return source === NAVIGATORS ? RESOLVED_NAVIGATORS : null;
    },
    load(id) {
      if (id !== RESOLVED_NAVIGATORS) return null;
      return `export const hasDrawer = ${mode === "development" || hasDrawer()};`;
    },
  };
}

export const QUERY = "virtual:flyck/query";
const RESOLVED_QUERY = "\0flyck:query";

/**
 * Serves TanStack Query's `focusManager` and `onlineManager` to flyck/entry when the app can resolve
 * `@tanstack/query-core`, so the router can drive it from app state without depending on it.
 */
export function queryPlugin(root: string): Plugin {
  return {
    name: "flyck:query",
    resolveId(source) {
      return source === QUERY ? RESOLVED_QUERY : null;
    },
    async load(id) {
      if (id !== RESOLVED_QUERY) return null;
      // Resolved from the app, not from flyck, which has it only for its own tests.
      const query = await this.resolve("@tanstack/query-core", resolve(root, "package.json"), { skipSelf: true });
      // `hasQuery` is a literal, so the bundler drops what flyck/entry installs only for Query.
      return query === null
        ? "export const focusManager = undefined; export const onlineManager = undefined; export const hasQuery = false;"
        : 'export { focusManager, onlineManager } from "@tanstack/query-core"; export const hasQuery = true;';
    },
  };
}
