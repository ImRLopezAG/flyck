import "../../test/register";
// links — begin
import { describe, expect, it } from "vite-plus/test";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";

/**
 * `/` (home), `/settings`, `/settings/billing` (`linking: false`), `/notes/$id` (universal), and
 * the `/account` layout, which turns linking off for `/account/profile` but not `/account/help`,
 * which opts back in.
 */
function app() {
  const root = createRootRoute({} as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const settings = createRoute({ getParentRoute: () => root, path: "settings" } as never);
  const billing = createRoute({ getParentRoute: () => root, path: "settings/billing", linking: false } as never);
  const note = createRoute({
    getParentRoute: () => root,
    path: "notes/$id",
    linking: { universal: true },
  } as never);
  const account = createRoute({ getParentRoute: () => root, path: "account", linking: false } as never);
  const profile = createRoute({ getParentRoute: () => account, path: "profile" } as never);
  const help = createRoute({ getParentRoute: () => account, path: "help", linking: { universal: true } } as never);
  const router = createRouter({
    routeTree: root.addChildren([home, settings, billing, note, account.addChildren([profile, help])]),
    linking: { prefixes: ["myapp://", "https://example.com"] },
  } as never);
  return { router };
}

describe("route linking", () => {
  it("opens an opted-in route from a web link and from the custom scheme", async () => {
    const { router } = app();
    expect(await router.openUrl("https://example.com/notes/42")).toBe(true);
    expect(router.state.location.pathname).toBe("/notes/42");
    expect(await router.openUrl("myapp://notes/7")).toBe(true);
    expect(router.state.location.pathname).toBe("/notes/7");
  });

  it("does not claim a web link for a route that did not opt in, but opens it from the custom scheme", async () => {
    const { router } = app();
    expect(await router.openUrl("https://example.com/settings")).toBe(false);
    expect(router.state.location.pathname).toBe("/");
    expect(await router.openUrl("myapp://settings")).toBe(true);
    expect(router.state.location.pathname).toBe("/settings");
  });

  it("ignores every deep link to a route with `linking: false`", async () => {
    const { router } = app();
    expect(await router.openUrl("myapp://settings/billing")).toBe(false);
    expect(await router.openUrl("https://example.com/settings/billing")).toBe(false);
    expect(router.state.location.pathname).toBe("/");
  });

  it("still opens an excluded route from an app path, which is not a deep link", async () => {
    const { router } = app();
    expect(await router.openUrl("/settings/billing", { source: "shortcut" })).toBe(true);
    expect(router.state.location.pathname).toBe("/settings/billing");
  });

  it("applies a layout's `linking` to its children until a child sets its own", async () => {
    const { router } = app();
    expect(await router.openUrl("myapp://account/profile")).toBe(false);
    expect(await router.openUrl("myapp://account/help")).toBe(true);
    expect(await router.openUrl("https://example.com/account/help")).toBe(true);
    expect(router.state.location.pathname).toBe("/account/help");
  });
});
// links — end
