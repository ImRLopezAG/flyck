import { createRouter } from "nitro-router";
import { queryClient } from "./queryClient";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({
    routeTree,
    context: { queryClient },
    // The workspace applies the nitro-ui-navigation patch, so resets after a redirect stay in sync.
    navigationFixes: true,
  });
}
