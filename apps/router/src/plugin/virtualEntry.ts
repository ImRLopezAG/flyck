import { dirname, resolve } from "node:path";
import type { Plugin } from "rolldown";
import type { RouterPluginOptions } from "./options";

export const ROUTER_ENTRY = "virtual:nitro-router/router-entry";

/** Resolves the module nitro-router/entry imports `getRouter` from to the app's `routerEntry`. */
export function routerEntryPlugin(root: string, options: RouterPluginOptions): Plugin {
  const treeDirectory = dirname(resolve(root, options.generatedRouteTree));
  return {
    name: "nitro-router:router-entry",
    resolveId(source) {
      return source === ROUTER_ENTRY ? resolve(treeDirectory, options.routerEntry) : null;
    },
  };
}
