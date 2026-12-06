import { createRouter } from "flyck";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({ routeTree, navigationFixes: true });
}
