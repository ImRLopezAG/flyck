// App route modules register their installed features before creating routes.
import "@flyck/flags/register";
import { createRootRoute, createRoute } from "flyck";

export const loads: string[] = [];
const root = createRootRoute();
const home = createRoute({ getParentRoute: () => root, path: "/" });
const premium = createRoute({
  getParentRoute: () => root,
  path: "/premium",
  flag: "premium",
  loader: () => void loads.push("premium"),
} as never);
export const routeTree = root.addChildren([home, premium]);
