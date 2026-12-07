import { createRootRoute, Outlet } from "flyck";

export const Route = createRootRoute({
  component: () => <Outlet />,
});
