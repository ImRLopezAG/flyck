import { resolvePath, type AnyRoute, type AnyRouter } from "@tanstack/router-core";

/** How much speculative screen code one router may evaluate. */
export interface WarmLimits {
  /**
   * Lazy routes warmed ahead of use over the router's life. Evaluated modules stay in memory
   * until the app restarts, so this caps what speculation can add. Defaults to 12.
   */
  maxWarmed?: number;
  /** Lazy routes waiting to warm; older requests are dropped first. Defaults to 4. */
  maxQueued?: number;
}

/** A route whose `.lazy` file has loaded (`true`) or is loading (a promise). */
type LazyState = AnyRoute & { _lazy?: true | Promise<void> };

function limit(value: number | undefined, fallback: number) {
  return value === undefined ? fallback : Number.isSafeInteger(value) && value > 0 ? value : 0;
}

/**
 * Evaluates the `.lazy` screen code of routes the user is likely to open next, one route per
 * turn of the event loop.
 *
 * Warming skips navigation callbacks, loaders and guards. Keep module initialization free of
 * side effects. The queue holds route objects, never hrefs. Router-core shares each
 * route's load between warming, preloading and navigation.
 */
export function createRouteWarmer(router: AnyRouter, active: () => boolean, limits: WarmLimits = {}) {
  const maxWarmed = limit(limits.maxWarmed, 12);
  const maxQueued = limit(limits.maxQueued, 4);
  const queue: LazyState[] = [];
  let warmed = 0;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const cold = (route: LazyState) => route.lazyFn !== undefined && route._lazy === undefined;

  function schedule() {
    if (stopped || running || timer !== undefined || queue.length === 0) return;
    timer = setTimeout(() => void step(), 0);
  }

  async function step() {
    timer = undefined;
    if (stopped) return;
    if (!active()) return cancel();
    const route = queue.shift();
    if (route === undefined) return;
    // Navigation or a preload may have loaded it while it waited.
    if (!cold(route) || warmed >= maxWarmed) return schedule();
    warmed += 1;
    running = true;
    try {
      // false loads lazy options only. Components can have arbitrary preload hooks.
      await router.loadRouteChunk(route, false);
    } catch {
      // Router-core clears the failed load so navigation can retry it.
      warmed -= 1;
    } finally {
      running = false;
      schedule();
    }
  }

  function cancel() {
    queue.length = 0;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  return {
    /** Routes waiting to warm. */
    get queued() {
      return queue.length;
    },
    /** Routes warmed ahead of use so far. */
    get warmed() {
      return warmed;
    },
    /**
     * Queues the cold `.lazy` routes `navigation` would match. Returns how many were queued; a
     * location that matches nothing, or fails to build, warms nothing.
     */
    warm(navigation: object | string): number {
      if (stopped || !active() || maxQueued === 0 || warmed >= maxWarmed) return 0;
      let routes: readonly LazyState[];
      try {
        // buildLocation would run search middleware and params/state callbacks on touch-down.
        const { to, from } =
          typeof navigation === "string" ? { to: navigation } : (navigation as { to?: string; from?: string });
        if (!to || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(to)) return 0;
        const path = typeof navigation === "string" ? to.split(/[?#]/, 1)[0]! : to;
        const pathname = resolvePath(from ?? router.state.location.pathname, path);
        routes = router.getMatchedRoutes(pathname)[0] as readonly LazyState[];
      } catch {
        return 0;
      }
      let added = 0;
      for (const route of routes) {
        if (!cold(route) || queue.includes(route)) continue;
        queue.push(route);
        added += 1;
      }
      // The newest request is the likeliest next screen; drop the oldest.
      if (queue.length > maxQueued) queue.splice(0, queue.length - maxQueued);
      schedule();
      return added;
    },
    /** Drops every waiting route; a route already evaluating finishes. */
    cancel,
    /** Stops warming for good, as the router disconnects. */
    dispose() {
      stopped = true;
      cancel();
    },
  };
}

export type RouteWarmer = ReturnType<typeof createRouteWarmer>;

/**
 * Starts loading the screen code of the routes a location matches, without running their loaders
 * or guards. Links call it on touch-down; call it for a gesture or screen that predicts the next
 * navigation as well. It does nothing for a route without a `.lazy` file, in the background, or
 * once the router's warm budget is spent.
 */
export function warmRoute(router: AnyRouter, navigation: object | string): void {
  (router as AnyRouter & { warmer?: RouteWarmer }).warmer?.warm(navigation);
}
