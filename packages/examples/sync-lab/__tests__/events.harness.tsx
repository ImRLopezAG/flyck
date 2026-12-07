import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import type { ReactNode } from "react";
import { describe, expect, fn, it, spyOn, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute, useBlocker, usePreventRemove } from "flyck";
import { renderRouter } from "@flyck/testing";

// onBeforeRemove against native removal. The harness cannot swipe, so a removal attempt is
// the GO_BACK the native back button and swipe send; the gestures run on the simulator.

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type BeforeRemove = { preventDefault: () => void; proceed: () => void };

function routes(onBeforeRemove: (event: BeforeRemove) => void, Draft?: () => ReactNode) {
  const root = createRootRoute();
  const list = createRoute({ getParentRoute: () => root, path: "/" });
  const draft = createRoute({ getParentRoute: () => root, path: "draft", onBeforeRemove, component: Draft } as never);
  const next = createRoute({ getParentRoute: () => root, path: "next" });
  const middle = createRoute({ getParentRoute: () => root, path: "middle" });
  return root.addChildren([list, middle, draft, next]);
}

const hrefs = (app: Awaited<ReturnType<typeof renderRouter>>) =>
  app.router.outlets.snapshot().outlets.main!.map((entry) => entry.href);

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

  it("without navigationFixes, onBeforeRemove that cancels still keeps the screen, with no warning", async () => {
    const warn = spyOn(console, "warn");
    const onBeforeRemove = fn((event: { preventDefault: () => void }) => event.preventDefault());
    const app = await renderRouter({ routeTree: routes(onBeforeRemove), initialUrl: "/draft" });
    await app.settle();
    app.dispatchNative({ type: "GO_BACK" });
    await pause(800);
    expect(app.router.state.location.pathname).toBe("/draft");
    expect(onBeforeRemove).toHaveBeenCalledTimes(1);
    // This build's navigation exports native prevention, so nothing warns that gestures go through.
    const warnings = warn.mock.calls.filter((call) => String(call[0]).includes("usePreventRemove"));
    expect(warnings.length).toBe(0);
    warn.mockRestore();
  });

  it("a blocked back approved later removes the screen it was attempted on", async () => {
    let approve = () => {};
    const app = await renderRouter({
      routeTree: routes((event) => {
        event.preventDefault();
        approve = event.proceed;
      }),
      initialUrl: "/draft",
      navigationFixes: true,
    });
    await app.settle();
    app.dispatchNative({ type: "GO_BACK" });
    await pause(800);
    expect(hrefs(app)).toEqual(["/", "/draft"]);
    approve();
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/"), { timeout: 3000 });
    await app.settle();
    expect(stackKeys(app.nativeState())).toBe(1);
  });

  it("a blocked go(-2) approved later pops both screens", async () => {
    let approve = () => {};
    const app = await renderRouter({
      routeTree: routes((event) => {
        event.preventDefault();
        approve = event.proceed;
      }),
      initialUrl: "/",
      navigationFixes: true,
    });
    await app.router.navigate({ to: "/middle" } as never);
    await app.router.navigate({ to: "/draft" } as never);
    await app.settle();
    app.router.history.go(-2);
    await pause(500);
    expect(hrefs(app)).toEqual(["/", "/middle", "/draft"]);
    approve();
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/"), { timeout: 3000 });
    await app.settle();
    expect(hrefs(app)).toEqual(["/"]);
    expect(stackKeys(app.nativeState())).toBe(1);
    app.expectInSync();
  });

  it("a back blocked on B and approved after C was pushed leaves C in place and keeps B", async () => {
    let approve = () => {};
    const app = await renderRouter({
      routeTree: routes((event) => {
        event.preventDefault();
        approve = event.proceed;
      }),
      initialUrl: "/draft",
      navigationFixes: true,
    });
    await app.settle();
    app.dispatchNative({ type: "GO_BACK" });
    await pause(800);
    await app.router.navigate({ to: "/next" } as never);
    await app.settle();
    approve();
    await pause(800);
    expect(hrefs(app)).toEqual(["/", "/draft", "/next"]);
    expect(app.router.state.location.pathname).toBe("/next");
    expect(stackKeys(app.nativeState())).toBe(3);
    app.expectInSync();
  });

  it("usePreventRemove blocks a native back while prevent is true and reports the attempt", async () => {
    const attempts = fn();
    function Draft() {
      usePreventRemove(true, attempts);
      return <Text>draft</Text>;
    }
    const app = await renderRouter({ routeTree: routes(() => {}, Draft), initialUrl: "/draft", navigationFixes: true });
    await app.settle();
    app.dispatchNative({ type: "GO_BACK" });
    await pause(800);
    expect(attempts).toHaveBeenCalledTimes(1);
    expect(app.router.state.location.pathname).toBe("/draft");
    expect(stackKeys(app.nativeState())).toBe(2);
    app.expectInSync();
  });

  it("useBlocker blocks the router navigations shouldBlockFn returns true for", async () => {
    const shouldBlockFn = fn(({ next }: { next: { pathname: string } }) => next.pathname === "/next");
    function Draft() {
      useBlocker({ shouldBlockFn });
      return <Text>draft</Text>;
    }
    const app = await renderRouter({ routeTree: routes(() => {}, Draft), initialUrl: "/draft", navigationFixes: true });
    await app.settle();
    // A blocked navigation never resolves, so it is not awaited.
    void app.router.navigate({ to: "/next" } as never);
    await pause(300);
    expect(shouldBlockFn).toHaveBeenCalled();
    expect(app.router.state.location.pathname).toBe("/draft");
    app.router.history.back();
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/"), { timeout: 3000 });
    await app.settle();
  });
});
