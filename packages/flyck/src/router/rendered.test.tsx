import "../../test/register";
import { notFound } from "@tanstack/router-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createRouter, type AnyFlyck } from "./createRouter";
import { createRootRoute, createRoute } from "./route";

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A route held by a gate, as a flag gate holds a route while its flag is off or still loading. */
function setup(gate: () => Promise<void> | void, initialHref = "/") {
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => "home" });
  const gated = createRoute({
    getParentRoute: () => root,
    path: "gated",
    beforeLoad: gate,
    loader: () => delay(50),
    component: () => "gated",
    pendingComponent: () => "gated pending",
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([home, gated]),
    initialHref,
    defaultPendingMs: 100,
    defaultPendingMinMs: 200,
  } as never) as AnyFlyck;
  const rendered = vi.fn();
  router.subscribe("onRendered", rendered);
  return { router, rendered };
}

const pendingMatches = [
  { id: "__root__", routeId: "__root__", status: "success" },
  { id: "/gated", routeId: "/gated", status: "pending" },
] as never;

describe("rendered commits", () => {
  const scrollTo = vi.fn();
  const errors = vi.spyOn(console, "error");
  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as { scrollTo?: unknown }).scrollTo = scrollTo;
    scrollTo.mockClear();
    errors.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as { scrollTo?: unknown }).scrollTo;
  });

  it("a commit that still holds a pending match is not reported as rendered", async () => {
    const { router } = setup(() => {});
    await vi.advanceTimersByTimeAsync(10);
    // router-core's commit emits onLoad from inside the update it hands to startTransition.
    const commit = () => router.emit({ type: "onLoad" } as never);
    expect(await router.startTransition(commit, pendingMatches)).toBe(false);
  });

  it("a shown pending fallback is still reported, so pendingMinMs starts", async () => {
    const { router } = setup(() => {});
    await vi.advanceTimersByTimeAsync(10);
    expect(await router.startTransition(() => {}, pendingMatches)).toBe(true);
  });

  it("an onRendered event never reaches the browser's scrollTo", async () => {
    const { router, rendered } = setup(() => {});
    await vi.advanceTimersByTimeAsync(10);
    const location = router.state.location;
    router.emit({ type: "onRendered", fromLocation: location, toLocation: location } as never);
    expect(rendered).toHaveBeenCalledTimes(1);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
  });

  it("an update reinstalls nothing: a later onRendered still never reaches scrollTo", async () => {
    const { router, rendered } = setup(() => {});
    await vi.advanceTimersByTimeAsync(10);
    const location = router.state.location;
    router.emit({ type: "onRendered", fromLocation: location, toLocation: location } as never);
    router.update({ ...router.options, defaultPendingMs: 150 } as never);
    router.emit({ type: "onRendered", fromLocation: location, toLocation: location } as never);
    await vi.advanceTimersByTimeAsync(10);
    expect(rendered).toHaveBeenCalledTimes(2);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
  });

  it("keeps a shown pending fallback for at least pendingMinMs", async () => {
    // Held 150 ms then loaded in 50 ms: the fallback shows at pendingMs (100) and the data is
    // ready at 200, but the fallback must stay until 100 + pendingMinMs (200) = 300.
    const { router } = setup(() => delay(150));
    await vi.advanceTimersByTimeAsync(10);
    const transition = router.startTransition;
    let shownAt: number | undefined;
    router.startTransition = async (update, matches) => {
      const shown = await transition(update, matches);
      if (shown) shownAt ??= Date.now();
      return shown;
    };
    let doneAt: number | undefined;
    router.subscribe("onResolved", () => {
      if (router.state.location.pathname === "/gated") doneAt ??= Date.now();
    });
    const start = Date.now();
    void router.navigate({ to: "/gated" } as never);
    await vi.advanceTimersByTimeAsync(250);
    expect(shownAt).toBeDefined();
    expect(router.state.matches.at(-1)?.status).toBe("pending");
    await vi.advanceTimersByTimeAsync(500);
    expect(router.state.matches.at(-1)?.status).toBe("success");
    expect(shownAt! - start).toBeGreaterThanOrEqual(100);
    expect(doneAt! - shownAt!).toBeGreaterThanOrEqual(200);
  });

  it("a gate that holds a deep link past pendingMs, then rejects it, never restores scroll", async () => {
    const { rendered } = setup(async () => {
      await delay(500);
      throw notFound();
    }, "/gated");
    await vi.advanceTimersByTimeAsync(4000);
    expect(rendered).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
  });

  it("a gate that holds a route past pendingMs, then lets it through on reload, never restores scroll", async () => {
    let open = false;
    const { router, rendered } = setup(async () => {
      await delay(500);
      if (!open) throw notFound();
    });
    await vi.advanceTimersByTimeAsync(10);
    void router.navigate({ to: "/gated" } as never);
    await vi.advanceTimersByTimeAsync(2000);
    open = true;
    void router.invalidate();
    await vi.advanceTimersByTimeAsync(2000);
    expect(router.state.location.pathname).toBe("/gated");
    expect(router.state.matches.at(-1)?.status).toBe("success");
    expect(rendered).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
  });
});
