import { createRouter } from "flyck";
import { routeTree } from "./routeTree.gen";
import { WEB_ORIGIN } from "./config";
import { queryClient } from "./outbox";

export function getRouter() {
  return createRouter({
    routeTree,
    // flyck persists and replays the client's offline mutations: the outbox.
    context: { queryClient },
    // The workspace applies the nitro-ui-navigation patch, which stack resets on sign-out need.
    navigationFixes: true,
    linking: { prefixes: [WEB_ORIGIN] },
  });
}
