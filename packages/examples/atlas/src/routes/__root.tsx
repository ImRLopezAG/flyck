import { createRootRoute, Outlet } from "flyck";
import { ThemeProvider } from "../generated/registry-lab/theme";

export const Route = createRootRoute({
  component: () => (
    <ThemeProvider palette="zinc">
      <Outlet />
    </ThemeProvider>
  ),
});
