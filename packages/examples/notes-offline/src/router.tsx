import { createRouter } from "nitro-router";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({
    routeTree,
    // The workspace applies the nitro-ui-navigation patch, which the editor's back handling needs.
    navigationFixes: true,
  });
}
