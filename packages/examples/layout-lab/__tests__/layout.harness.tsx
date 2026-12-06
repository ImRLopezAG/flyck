import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { isNotFound } from "nitro-router";
import { renderRouter } from "nitro-router/testing";
import { greeting } from "@/app/modules/greeting";
import { expectedGreeting } from "../src/app/__tests__/expected";
import { routeTree } from "../src/routeTree.gen";

// The app keeps its routes in src/app, with colocated modules/ and __tests__/ folders that
// routeFileIgnorePattern keeps out of the route tree, and imports through the "@/*" alias.

async function launch(initialUrl: string) {
  const app = await renderRouter({ routeTree, initialUrl, navigationFixes: true });
  await app.settle();
  return app;
}

describe("layout-lab: configurable paths", () => {
  it("routes come from src/app, and colocated folders are not routes", async () => {
    const app = await launch("/");
    expect(app.router.state.location.pathname).toBe("/");
    const ids = Object.keys(app.router.routesById);
    expect(ids).toContain("/");
    expect(ids).toContain("/about");
    expect(ids.some((id) => id.includes("modules") || id.includes("__tests__"))).toBe(false);
    app.expectInSync();
  });

  it("an aliased import resolves the platform's own file", () => {
    expect(greeting).toBe(Platform.OS === "ios" ? expectedGreeting.ios : expectedGreeting.android);
  });

  it("the iOS-only route renders on iOS and is not found on Android", async () => {
    const app = await launch("/");
    await app.router.navigate({ to: "/about" });
    await app.settle();
    const matchOf = (routeId: string) => app.router.state.matches.find((match) => match.routeId === routeId);
    await waitFor(() => {
      if (Platform.OS === "ios") expect(matchOf("/about")?.status).toBe("success");
      else expect(isNotFound(matchOf("__root__")?.error)).toBe(true);
    });
    app.expectInSync();
  });
});
