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
