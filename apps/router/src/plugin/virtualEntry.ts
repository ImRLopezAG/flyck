import { dirname, resolve } from "node:path";
import type { Plugin } from "rolldown";
import type { RouterPluginOptions } from "./options";

export const ROUTER_ENTRY = "virtual:nitro-router/router-entry";
export const SLOTS = "virtual:nitro-router/slots";

/**
 * Resolves the modules nitro-router/entry imports: `getRouter` from the app's `routerEntry`, and
 * the generated slot registry.
 */
export function routerEntryPlugin(root: string, options: RouterPluginOptions): Plugin {
  const treeDirectory = dirname(resolve(root, options.generatedRouteTree));
  return {
    name: "nitro-router:router-entry",
    resolveId(source) {
      if (source === SLOTS) return resolve(root, "node_modules/.cache/nitro-router/slots/index.js");
      return source === ROUTER_ENTRY ? resolve(treeDirectory, options.routerEntry) : null;
    },
  };
}

export const QUERY = "virtual:nitro-router/query";
const RESOLVED_QUERY = "\0nitro-router:query";

/**
 * Serves TanStack Query's `focusManager` and `onlineManager` to nitro-router/entry when the app can resolve
 * `@tanstack/query-core`, so the router can drive it from app state without depending on it.
 */
export function queryPlugin(root: string): Plugin {
  return {
    name: "nitro-router:query",
    resolveId(source) {
      return source === QUERY ? RESOLVED_QUERY : null;
    },
    async load(id) {
      if (id !== RESOLVED_QUERY) return null;
      // Resolved from the app, not from nitro-router, which has it only for its own tests.
      const query = await this.resolve("@tanstack/query-core", resolve(root, "package.json"), { skipSelf: true });
      return query === null
        ? "export const focusManager = undefined; export const onlineManager = undefined;"
        : 'export { focusManager, onlineManager } from "@tanstack/query-core";';
    },
  };
}
