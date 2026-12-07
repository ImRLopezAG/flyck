import "@flyck/devtools/register";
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
import { renderRouter } from "@flyck/testing";

// @flyck/testing: mount a routed app on the device and check router and native agree.

function routeTree() {
  const screen = (name: string) => () => <Text>{name}</Text>;
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: screen("home") });
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" });
  const inbox = createRoute({ getParentRoute: () => tabs, path: "inbox" });
  const inboxIndex = createRoute({ getParentRoute: () => inbox, path: "/", component: screen("inbox") });
  const message = createRoute({ getParentRoute: () => inbox, path: "$id", component: screen("message") });
  const library = createRoute({ getParentRoute: () => tabs, path: "library" });
  const libraryIndex = createRoute({ getParentRoute: () => library, path: "/", component: screen("library") });
  return root.addChildren([
    home,
    tabs.addChildren([inbox.addChildren([inboxIndex, message]), library.addChildren([libraryIndex])]),
  ]);
}

const hrefs = (app: Awaited<ReturnType<typeof renderRouter>>, outlet: string) =>
  app.router.outlets.snapshot().outlets[outlet]!.map((entry) => entry.href);

describe("testing", () => {
  it("renders an initial URL two screens deep with its stack, in sync", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/inbox/42" });
    expect(hrefs(app, "/_tabs/inbox")).toEqual(["/inbox", "/inbox/42"]);
    app.expectInSync();
  });

  it("expectInSync fails with a readable diff when native never got a change", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/inbox/42" });
    // Change the router side only, the way a lost native pop would.
    app.router.outlets.nativePopped("/_tabs/inbox", 1);
    let message = "";
    try {
      app.expectInSync();
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain("Router and native disagree");
    expect(message).toContain("/_tabs/inbox out-of-sync");
  });

  it("a cancelled swipe-back leaves the location and stack unchanged", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/inbox/42" });
    await app.swipeBack({ cancel: true });
    expect(app.router.state.location.pathname).toBe("/inbox/42");
    expect(hrefs(app, "/_tabs/inbox")).toEqual(["/inbox", "/inbox/42"]);
  });

  it("native back and tab switches are written back to the router", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/inbox/42" });
    await app.nativeBack();
    expect(app.router.state.location.pathname).toBe("/inbox");
    await app.switchTab("/_tabs/library");
    expect(app.router.state.location.pathname).toBe("/library");
    app.expectInSync();
  });
});
