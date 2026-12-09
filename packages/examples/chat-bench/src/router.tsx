import { createRouter } from "flyck";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({
    routeTree,
    // The workspace applies the nitro-ui-navigation patch, which stack resets on sign-out need.
    navigationFixes: true,
  });
}
