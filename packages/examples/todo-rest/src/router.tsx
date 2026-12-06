import { createRouter } from "nitro-router";
import { routeTree } from "./routeTree.gen";
import { queryClient } from "./todos";
// Loading the module registers the shopping list's outbox handlers before the queue restores.
import "./shopping";

export function getRouter() {
  return createRouter({
    routeTree,
    // nitro-router persists and replays this client's offline mutations.
    context: { queryClient },
  });
}
