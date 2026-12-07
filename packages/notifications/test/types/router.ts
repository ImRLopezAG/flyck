import { createRootRoute, createRoute, createRouter } from "flyck";
const root = createRootRoute();
const notes = createRoute({ getParentRoute: () => root, path: "notes" });
const note = createRoute({ getParentRoute: () => root, path: "notes/$id" });
const routeTree = root.addChildren([notes, note]);
const router = createRouter({ routeTree });
type AppRouter = typeof router;

declare module "flyck" {
  interface Register {
    router: AppRouter;
  }
}

const rootRoute = createRootRoute();
const tabsRoute = createRoute({ getParentRoute: () => rootRoute, id: "_tabs" });
const notesRoute = createRoute({ getParentRoute: () => tabsRoute, path: "notes" });
declare module "@tanstack/router-core" {
  interface FileRoutesByPath {
    "/_tabs/notes/$id": {
      id: "/_tabs/notes/$id";
      path: "/$id";
      fullPath: "/notes/$id";
      preLoaderRoute: unknown;
      parentRoute: typeof notesRoute;
    };
  }
}
