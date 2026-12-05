import { createRouter } from "nitro-router";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({
    routeTree,
    // The workspace applies the nitro-ui-navigation patch, so the profile form can stop the back
    // gesture and back button while it has unsaved edits.
    navigationFixes: true,
  });
}
