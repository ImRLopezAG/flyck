import "../../test/register";
import type { AnyRouteMatch } from "@tanstack/router-core";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { RouterContext } from "../router/context";
import { createRouter, type AnyFlyck } from "../router/createRouter";
import { Matches } from "../router/Matches";
import { createRootRoute, createRoute } from "../router/route";
import { createReconciler, NATIVE_KEY_PARAM, type NativeAction, type NativeState } from "./reconciler";

interface Push {
  at: number;
  href: string;
  /** What the pushed screen showed when it appeared. */
  shows: string;
}

/** A single native stack that applies the reconciler's actions at once and reports them back. */
function connectNative(router: AnyFlyck) {
  const stack = [router.outlets.snapshot().outlets.main![0]!.nativeKey];
  const pushes: Push[] = [];
  const state = (): NativeState => ({
    type: "stack",
    key: "main",
    index: stack.length - 1,
    routes: stack.map((nativeKey, index) => ({
      name: "Screen",
      key: `Screen-${index}`,
      params: { [NATIVE_KEY_PARAM]: nativeKey },
    })),
  });
  const entryOf = (nativeKey: string) =>
    router.outlets.snapshot().outlets.main!.find((entry) => entry.nativeKey === nativeKey);
  const reconciler = createReconciler({
    tree: router.outlets,
    layout: { kind: "stack", outlet: "main" },
    dispatch: (action: NativeAction) => {
      if (action.type === "PUSH") {
        const key = action.payload.params[NATIVE_KEY_PARAM];
        stack.push(key);
        const entry = entryOf(key)!;
        pushes.push({ at: Date.now(), href: entry.href, shows: render(router, entry.matches) });
      }
      if (action.type === "POP") stack.splice(stack.length - action.payload.count);
      queueMicrotask(() => reconciler.onStateChange(state()));
    },
    whenQuiet: () => () => {},
  });
  reconciler.ready(state());
  return { pushes, shown: () => render(router, entryOf(stack.at(-1)!)?.matches), stack };
}

function render(router: AnyFlyck, matches: readonly unknown[] | undefined) {
  if (matches === undefined) return "";
  return renderToString(
    createElement(
      RouterContext.Provider,
      { value: router },
      createElement(Matches, { matches: matches as AnyRouteMatch[], depth: 1 }),
    ),
  );
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function setup(route: { loaderMs: number; pendingMs?: number; fail?: boolean }) {
  const loader = vi.fn(async () => {
    await delay(route.loaderMs);
    if (route.fail === true) throw new Error("offline");
    return "loaded";
  });
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => "home" });
  const slow = createRoute({
    getParentRoute: () => root,
    path: "slow",
    loader,
    ...(route.pendingMs === undefined ? {} : { pendingMs: route.pendingMs }),
    component: () => "slow data",
    pendingComponent: () => "slow pending",
    errorComponent: () => "slow failed",
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([home, slow]),
    initialHref: "/",
    defaultPendingMs: 300,
  } as never) as AnyFlyck;
  return { router, loader, native: connectNative(router) };
}

describe("pending navigations", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a loader faster than pendingMs pushes once, with data, and never shows pendingComponent", async () => {
    const { router, native } = setup({ loaderMs: 100 });
    await vi.advanceTimersByTimeAsync(10);
    const start = Date.now();
    void router.navigate({ to: "/slow" } as never);
    await vi.advanceTimersByTimeAsync(1000);
    expect(native.pushes).toEqual([{ at: start + 100, href: "/slow", shows: "slow data" }]);
  });

  it("a loader slower than pendingMs pushes at pendingMs showing pendingComponent, then swaps to data", async () => {
    const { router, native } = setup({ loaderMs: 2000 });
    await vi.advanceTimersByTimeAsync(10);
    const start = Date.now();
    void router.navigate({ to: "/slow" } as never);
    await vi.advanceTimersByTimeAsync(299);
    expect(native.pushes).toEqual([]);
    await vi.advanceTimersByTimeAsync(11);
    expect(native.pushes).toHaveLength(1);
    expect(native.pushes[0]!.at - start).toBeGreaterThanOrEqual(300);
    expect(native.pushes[0]!.at - start).toBeLessThan(310);
    expect(native.pushes[0]!.shows).toBe("slow pending");
    await vi.advanceTimersByTimeAsync(2000);
    expect(native.pushes).toHaveLength(1);
    expect(native.shown()).toBe("slow data");
  });

  it("a route that always waits (pendingMs Infinity) does not push until its loader resolves", async () => {
    const { router, native } = setup({ loaderMs: 2000, pendingMs: Infinity });
    await vi.advanceTimersByTimeAsync(10);
    const start = Date.now();
    void router.navigate({ to: "/slow" } as never);
    await vi.advanceTimersByTimeAsync(1999);
    expect(native.pushes).toEqual([]);
    await vi.advanceTimersByTimeAsync(10);
    expect(native.pushes).toEqual([{ at: start + 2000, href: "/slow", shows: "slow data" }]);
  });

  it("a route that pushes first (pendingMs 0) pushes right away showing pendingComponent", async () => {
    const { router, native } = setup({ loaderMs: 2000, pendingMs: 0 });
    await vi.advanceTimersByTimeAsync(10);
    void router.navigate({ to: "/slow" } as never);
    await vi.advanceTimersByTimeAsync(5);
    expect(native.pushes.map((push) => push.shows)).toEqual(["slow pending"]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(native.shown()).toBe("slow data");
  });

  it("a loader that throws while waiting pushes the route's errorComponent", async () => {
    const { router, native } = setup({ loaderMs: 100, fail: true });
    await vi.advanceTimersByTimeAsync(10);
    void router.navigate({ to: "/slow" } as never);
    await vi.advanceTimersByTimeAsync(500);
    expect(native.pushes.map((push) => push.shows)).toEqual(["slow failed"]);
  });

  it("a loader that throws after the screen was pushed shows errorComponent on that screen", async () => {
    const { router, native } = setup({ loaderMs: 1000, fail: true });
    await vi.advanceTimersByTimeAsync(10);
    void router.navigate({ to: "/slow" } as never);
    await vi.advanceTimersByTimeAsync(2000);
    expect(native.pushes.map((push) => push.shows)).toEqual(["slow pending"]);
    expect(native.shown()).toBe("slow failed");
  });

  it("tapping a waiting link twice before its loader resolves pushes the screen once", async () => {
    const { router, native } = setup({ loaderMs: 200 });
    await vi.advanceTimersByTimeAsync(10);
    void router.navigate({ to: "/slow" } as never);
    await vi.advanceTimersByTimeAsync(50);
    void router.navigate({ to: "/slow" } as never);
    await vi.advanceTimersByTimeAsync(1000);
    expect(native.pushes.map((push) => push.href)).toEqual(["/slow"]);
    expect(native.stack).toHaveLength(2);
  });

  it("pendingMinMs keeps pendingComponent up for at least that long", async () => {
    const { router, native } = setup({ loaderMs: 350 });
    (router.options as { defaultPendingMinMs?: number }).defaultPendingMinMs = 500;
    await vi.advanceTimersByTimeAsync(10);
    void router.navigate({ to: "/slow" } as never);
    await vi.advanceTimersByTimeAsync(700);
    expect(native.shown()).toBe("slow pending");
    await vi.advanceTimersByTimeAsync(200);
    expect(native.shown()).toBe("slow data");
  });
});
