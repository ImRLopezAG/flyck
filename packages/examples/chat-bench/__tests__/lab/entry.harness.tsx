import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { createContext, useContext } from "react";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRouteWithContext, createRoute, createRouter, notFound, Outlet } from "flyck";
import { Root } from "flyck/internal";

// The app root: __root wraps the native root stack, and screens render inside its providers.

const Theme = createContext("none");
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function setup(seen: string[]) {
  const root = createRootRouteWithContext<{ user: string }>()({
    component: () => (
      <Theme.Provider value="dark">
        <Outlet />
      </Theme.Provider>
    ),
    notFoundComponent: () => {
      seen.push("root-not-found");
      return <Text>root not found</Text>;
    },
  });
  const index = createRoute({
    getParentRoute: () => root,
    path: "/",
    screen: { title: "Home" },
    component: function Index() {
      seen.push(`index:${useContext(Theme)}:${Index.name}`);
      return <Text>index</Text>;
    },
  });
  const missing = createRoute({
    getParentRoute: () => root,
    path: "missing",
    loader: () => {
      throw notFound();
    },
  });
  let created = 0;
  const getRouter = () => {
    created++;
    return createRouter({ routeTree: root.addChildren([index, missing]), context: { user: "a" } });
  };
  return { getRouter, created: () => created };
}

describe("entry", () => {
  it("renders the index route inside __root's component and providers", async () => {
    const seen: string[] = [];
    const { getRouter } = setup(seen);
    await render(<Root getRouter={getRouter as never} />);
    await waitFor(() => expect(seen).toContain("index:dark:Index"));
  });

  it("a route with no notFoundComponent that throws notFound() renders __root's", async () => {
    const seen: string[] = [];
    const { getRouter } = setup(seen);
    let router: ReturnType<typeof getRouter> | undefined;
    await render(<Root getRouter={(() => (router = getRouter())) as never} />);
    await waitFor(() => expect(router).toBeDefined());
    await router!.navigate({ to: "/missing" } as never);
    await waitFor(() => expect(seen).toContain("root-not-found"));
  });

  it("calls getRouter exactly once across re-renders", async () => {
    const seen: string[] = [];
    const { getRouter, created } = setup(seen);
    const result = await render(<Root getRouter={getRouter as never} />);
    await result.rerender(<Root getRouter={getRouter as never} />);
    await pause(300);
    await result.rerender(<Root getRouter={getRouter as never} />);
    expect(created()).toBe(1);
  });
});
