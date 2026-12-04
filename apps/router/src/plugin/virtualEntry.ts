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
