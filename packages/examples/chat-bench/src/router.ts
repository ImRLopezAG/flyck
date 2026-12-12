import { createRouter } from "flyck";
import { routeTree } from "./routeTree.gen";
import { queryClient } from "./app/modules/store/outbox";

export function getRouter() {
  return createRouter({
    routeTree,
    // A queryClient in the context turns on flyck's offline mutations: the outbox's queue.
    context: { queryClient },
    // The workspace applies the nitro-ui-navigation patch, which stack resets on sign-out need.
    navigationFixes: true,
  });
}
