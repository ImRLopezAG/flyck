import { createRouter } from "nitro-router";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({ routeTree, context: { lab: "sync" } });
}
