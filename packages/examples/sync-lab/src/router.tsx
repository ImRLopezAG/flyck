import { createRouter } from "nitro-router";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  // sync-lab applies the nitro-ui-navigation patch, so the features that need it are on.
  return createRouter({
    routeTree,
    context: { lab: "sync" },
    navigationFixes: true,
    restoreState: { enabled: true },
  });
}
