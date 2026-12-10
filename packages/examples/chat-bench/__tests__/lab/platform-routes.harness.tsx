import "../app";
import type { ReactNode } from "react";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { isNotFound } from "flyck";
import { renderRouter } from "@flyck/testing";
import { routeTree } from "../../src/routeTree.gen";

// A platform-only file route, against the app's real route tree: Settings › Developer › Lab has
// `ios-only.ios.tsx`. The Android bundle keeps the route for typed links, but it throws notFound()
// before loading, so the nearest not-found screen renders instead.

describe("platform-only file routes", () => {
  it("the iOS-only route shows its screen on iOS and the not-found screen on Android", async () => {
    const app = await renderRouter({ routeTree, initialUrl: "/settings/lab", navigationFixes: true });
    await app.settle();
    expect(app.router.state.location.pathname).toBe("/settings/lab");
    const rendered: string[] = [];
    const routes = app.router.routesById as Record<
      string,
      { options: { component?: unknown; notFoundComponent?: unknown } }
    >;
    const record = (
      route: (typeof routes)[string] | undefined,
      key: "component" | "notFoundComponent",
      name: string,
    ) => {
      const Original = route?.options[key] as ((props: object) => ReactNode) | undefined;
      if (route === undefined || Original === undefined) return;
      route.options[key] = (props: object) => {
        rendered.push(name);
        return <Original {...props} />;
      };
    };
    record(routes["/settings/lab/ios-only"], "component", "ios-only screen");
    // Whichever route above it has a not-found screen shows it; record them all.
    for (const [id, route] of Object.entries(routes)) record(route, "notFoundComponent", `not found (${id})`);
    await app.router.navigate({ to: "/settings/lab/ios-only" });
    await app.settle();
    expect(app.router.state.location.pathname).toBe("/settings/lab/ios-only");
    const matchOf = (routeId: string) => app.router.state.matches.find((match) => match.routeId === routeId);
    if (Platform.OS === "ios") {
      expect(matchOf("/settings/lab/ios-only")?.status).toBe("success");
      await waitFor(() => expect(rendered).toContain("ios-only screen"));
      expect(rendered.some((name) => name.startsWith("not found"))).toBe(false);
    } else {
      expect(app.router.state.matches.some((match) => isNotFound(match.error))).toBe(true);
      await waitFor(() => expect(rendered.some((name) => name.startsWith("not found"))).toBe(true));
      expect(rendered).not.toContain("ios-only screen");
    }
    app.expectInSync();
  });
});
