import { describe, expect, it } from "nitro-ui-harness";
import { isNotFound } from "flyck";
import { renderRouter } from "@flyck/testing";
import { routeTree } from "../src/routeTree.gen";

// The showcase's routes against its real route tree: every example opens, and after each step
// the router location, the outlet stacks and the native screens agree.

async function launch(initialUrl: string) {
  const app = await renderRouter({ routeTree, initialUrl, linking: { prefixes: ["nitrouishowcase://"] } });
  await app.settle();
  return app;
}

type App = Awaited<ReturnType<typeof launch>>;
const at = (app: App) => decodeURIComponent(app.router.state.location.pathname);
const stack = (app: App, outlet: string) =>
  app.router.outlets.snapshot().outlets[outlet]?.map((entry) => entry.href.split("?")[0]) ?? [];

const EXAMPLES = "/_tabs/examples";
const SPLIT = "/_tabs/split";

const pushed = [
  "/examples/scroll-content-offset",
  "/examples/images",
  "/examples/animations",
  "/examples/typography",
  "/examples/text-input",
  "/examples/linear-gradient",
  "/examples/shadows",
  "/examples/colors",
  "/examples/appearance",
  "/examples/masked-view",
  "/examples/list",
  "/examples/scroll-view",
  "/examples/platform",
] as const;

describe("nitro-ui-showcase routes", () => {
  it("opens on the examples list", async () => {
    const app = await launch("/");
    expect(at(app)).toBe("/examples");
    expect(stack(app, EXAMPLES)).toEqual(["/examples"]);
    app.expectInSync();
  });

  it("every example screen renders over the list, in sync with native", async () => {
    const app = await launch("/examples");
    for (const to of pushed) {
      await app.router.navigate({ to });
      await app.settle({ timeout: 5000 });
      expect(at(app)).toBe(to);
      expect(stack(app, EXAMPLES)).toEqual(["/examples", to]);
      app.expectInSync();
      await app.nativeBack();
      expect(at(app)).toBe("/examples");
    }
  });

  it("a bundled image opens its detail, and back returns to the gallery", async () => {
    const app = await launch("/examples/images");
    await app.router.navigate({ to: "/examples/images/$imageId", params: { imageId: "landscape-png" } });
    await app.settle();
    // A deep link keeps the list beneath, so back goes where it would after tapping through.
    expect(stack(app, EXAMPLES)).toEqual(["/examples", "/examples/images", "/examples/images/landscape-png"]);
    app.expectInSync();
    await app.swipeBack();
    expect(at(app)).toBe("/examples/images");
    app.expectInSync();
  });

  it("an unknown image is not found", async () => {
    const app = await launch("/examples/images/missing");
    const matches = app.router.state.matches as { status: string; error?: unknown; globalNotFound?: boolean }[];
    expect(
      matches.some((match) => match.status === "notFound" || match.globalNotFound === true || isNotFound(match.error)),
    ).toBe(true);
  });

  it("modals stack, replace and close all", async () => {
    const app = await launch("/examples");
    await app.router.navigate({ to: "/examples/modal", search: { depth: 1 } });
    await app.settle();
    await app.router.navigate({ to: "/examples/modal", search: { depth: 2 } });
    await app.settle();
    expect(app.router.state.location.search).toEqual({ depth: 2 });
    app.expectInSync();
    await app.router.navigate({ to: "/examples/modal", search: { depth: 3 }, replace: true });
    await app.settle();
    expect(app.router.state.location.search).toEqual({ depth: 3 });
    app.expectInSync();
    await app.router.navigate({ to: "/examples" });
    await app.settle();
    expect(at(app)).toBe("/examples");
    app.expectInSync();
  });

  it("the sheets open and swipe away", async () => {
    const app = await launch("/examples");
    for (const to of ["/examples/scroll-view-sheet", "/examples/sheet-options"] as const) {
      await app.router.navigate({ to, search: to === "/examples/sheet-options" ? { depth: 1 } : undefined } as never);
      await app.settle();
      expect(at(app)).toBe(to);
      app.expectInSync();
      await app.dismissSheet();
      expect(at(app)).toBe("/examples");
      app.expectInSync();
    }
  });

  it("the nested modal pushes its platform screen", async () => {
    const app = await launch("/examples");
    await app.router.navigate({ to: "/examples/nested-modal" });
    await app.settle();
    await app.router.navigate({ to: "/examples/nested-modal-platform" });
    await app.settle();
    expect(at(app)).toBe("/examples/nested-modal-platform");
    app.expectInSync();
  });

  it("switches to the typography and split tabs, and opens a note in the split view", async () => {
    const app = await launch("/examples");
    await app.switchTab("/_tabs/typography");
    expect(at(app)).toBe("/typography");
    app.expectInSync();
    await app.switchTab(SPLIT);
    expect(at(app)).toBe("/split");
    await app.router.navigate({ to: "/split/$note", params: { note: "Trip ideas" } });
    await app.settle();
    await app.router.navigate({ to: "/split/info/$note", params: { note: "Trip ideas" } });
    await app.settle();
    expect(stack(app, SPLIT)).toEqual(["/split", "/split/Trip%20ideas", "/split/info/Trip%20ideas"]);
    app.expectInSync();
    await app.nativeBack();
    expect(at(app)).toBe("/split/Trip ideas");
    app.expectInSync();
  });

  it("deep links open an example", async () => {
    const app = await launch("/examples");
    expect(await app.openUrl("nitrouishowcase://examples/colors")).toBe(true);
    await app.settle();
    expect(at(app)).toBe("/examples/colors");
    app.expectInSync();
  });
});
