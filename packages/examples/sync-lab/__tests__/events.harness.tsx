import { describe, expect, fn, it, spyOn, waitFor } from "nitro-ui-harness";
import { createRootRoute, createRoute } from "nitro-router";
import { renderRouter } from "nitro-router/testing";

// onBeforeRemove against native removal. The harness cannot swipe, so a removal attempt is
// the GO_BACK the native back button and swipe send; the gestures run on the simulator.

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function routes(onBeforeRemove: (event: { preventDefault: () => void }) => void) {
  const root = createRootRoute();
  const list = createRoute({ getParentRoute: () => root, path: "/" });
  const draft = createRoute({ getParentRoute: () => root, path: "draft", onBeforeRemove } as never);
  return root.addChildren([list, draft]);
}

const stackKeys = (state: { routes: unknown[] } | undefined) => state?.routes.length;

describe("events", () => {
  it("with navigationFixes, onBeforeRemove that cancels keeps the screen and the location", async () => {
    const onBeforeRemove = fn((event: { preventDefault: () => void }) => event.preventDefault());
    const app = await renderRouter({ routeTree: routes(onBeforeRemove), initialUrl: "/draft", navigationFixes: true });
    await app.settle();
    app.dispatchNative({ type: "GO_BACK" });
    await pause(800);
    expect(onBeforeRemove).toHaveBeenCalledTimes(1);
    expect(app.router.state.location.pathname).toBe("/draft");
    expect(stackKeys(app.nativeState())).toBe(2);
    app.expectInSync();
  });

  it("with navigationFixes, a router back that onBeforeRemove cancels is blocked", async () => {
    const onBeforeRemove = fn((event: { preventDefault: () => void }) => event.preventDefault());
    const app = await renderRouter({ routeTree: routes(onBeforeRemove), initialUrl: "/draft", navigationFixes: true });
    await app.settle();
    app.router.history.back();
    await pause(500);
    expect(onBeforeRemove).toHaveBeenCalled();
    expect(app.router.state.location.pathname).toBe("/draft");
    app.expectInSync();
  });

  it("with navigationFixes, onBeforeRemove that allows the removal lets back pop", async () => {
    const onBeforeRemove = fn();
    const app = await renderRouter({ routeTree: routes(onBeforeRemove), initialUrl: "/draft", navigationFixes: true });
    await app.settle();
    app.dispatchNative({ type: "GO_BACK" });
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/"), { timeout: 3000 });
    await app.settle();
    expect(onBeforeRemove).toHaveBeenCalledTimes(1);
  });

  it("without navigationFixes, onBeforeRemove warns once in development and the pop proceeds", async () => {
    const warn = spyOn(console, "warn");
    const onBeforeRemove = fn((event: { preventDefault: () => void }) => event.preventDefault());
    const app = await renderRouter({ routeTree: routes(onBeforeRemove), initialUrl: "/draft" });
    await app.settle();
    await app.nativeBack();
    expect(app.router.state.location.pathname).toBe("/");
    const warnings = warn.mock.calls.filter((call) => String(call[0]).includes("navigationFixes"));
    expect(warnings.length).toBe(1);
    warn.mockRestore();
  });
});
