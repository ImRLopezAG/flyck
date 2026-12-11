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
