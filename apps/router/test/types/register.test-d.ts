import { test } from "vite-plus/test";
import { createRootRouteWithContext, createRoute, createRouter } from "../../src/index";

const root = createRootRouteWithContext<{ user: string; theme: "dark" | "light" }>()({});
const routeTree = root.addChildren([createRoute({ getParentRoute: () => root, path: "/" })]);

test("getRouter's context must satisfy the root's RouterContext", () => {
  createRouter({ routeTree, context: { user: "a", theme: "dark" } });
  // @ts-expect-error theme is missing
  createRouter({ routeTree, context: { user: "a" } });
  // @ts-expect-error user has the wrong type
  createRouter({ routeTree, context: { user: 1, theme: "dark" } });
});
