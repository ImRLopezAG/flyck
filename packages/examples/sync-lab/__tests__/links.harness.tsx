import "@flyck/devtools/register";
// links — begin
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { renderRouter, simulateDeepLink } from "@flyck/testing";

// Route `linking` through simulateDeepLink: web links reach only opted-in routes, and
// `linking: false` refuses every deep link.

function routeTree() {
  const screen = (name: string) => () => <Text>{name}</Text>;
  const root = createRootRoute({ notFoundComponent: screen("lab not found") });
  const home = createRoute({ getParentRoute: () => root, path: "/", component: screen("home") });
  const notes = createRoute({
    getParentRoute: () => root,
    path: "notes/$id",
    linking: { universal: true },
    component: screen("note"),
  });
  const settings = createRoute({ getParentRoute: () => root, path: "settings", component: screen("settings") });
  const billing = createRoute({
    getParentRoute: () => root,
    path: "settings/billing",
    linking: false,
    component: screen("billing"),
  });
  return root.addChildren([home, notes, settings, billing]);
}

const linking = { prefixes: ["myapp://", "https://example.com"] };

describe("route linking", () => {
  it("opens an opted-in route from a web link with source deepLink, and the stacks agree", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/", linking });
    expect(await simulateDeepLink(app, "https://example.com/notes/42")).toBe(true);
    expect(app.router.state.location.pathname).toBe("/notes/42");
    expect(app.router.state.location.state.source).toBe("deepLink");
    app.expectInSync();
  });

  it("does not claim a web link for an unopted route, but opens it from the custom scheme", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/", linking });
    expect(await simulateDeepLink(app, "https://example.com/settings")).toBe(false);
    expect(app.router.state.location.pathname).toBe("/");
    expect(await simulateDeepLink(app, "myapp://settings")).toBe(true);
    expect(app.router.state.location.pathname).toBe("/settings");
    app.expectInSync();
  });

  it("opens nothing for a linking: false route, by custom scheme or web link", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/", linking });
    expect(await simulateDeepLink(app, "myapp://settings/billing")).toBe(false);
    expect(await simulateDeepLink(app, "https://example.com/settings/billing")).toBe(false);
    expect(app.router.state.location.pathname).toBe("/");
    app.expectInSync();
  });
});
// links — end
