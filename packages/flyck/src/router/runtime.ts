import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import type { OutletTree } from "../history/outletHistory";
import { isRedirectState } from "../history/outletHistory";

/** The routes of a match chain that run middleware, which decide who may see its data. */
function middlewareChain(router: AnyRouter, matches: readonly AnyRouteMatch[]) {
  const routes = router.routesById as Record<string, AnyRoute>;
  return matches
    .filter(
      (match) =>
        ((routes[match.routeId]?.options as { middleware?: unknown[] } | undefined)?.middleware?.length ?? 0) > 0,
    )
    .map((match) => match.routeId)
    .join(">");
}

/**
 * Loads the router on every history change and records each resolved location's matches on
 * the outlet entry that navigation created. Returns a function that disconnects it.
 */
export function connectRouter(
  router: AnyRouter,
  tree: OutletTree,
  options: { forgetOnRedirect?: boolean; deferInitialLoad?: boolean } = {},
) {
  const stopLoading = router.history.subscribe(router.load);
  const stopCommitting = router.subscribe("onResolved", ({ toLocation }) => {
    const key = toLocation.state.__TSR_key;
    if (key !== undefined) tree.commit(key, router.state.matches);
    // A redirect that only replaced the current screen leaves the others reachable by back, so
    // screens behind other middleware stop showing their data until they load again.
    if (options.forgetOnRedirect === true && key !== undefined && isRedirectState(toLocation.state)) {
      const target = middlewareChain(router, router.state.matches);
      tree.forget((matches) => middlewareChain(router, matches as AnyRouteMatch[]) !== target, key);
      router.clearCache({ filter: (match) => !router.state.matches.some((active) => active.id === match.id) });
    }
  });
  if (options.deferInitialLoad !== true) void router.load();
  return () => {
    stopLoading();
    stopCommitting();
    // router-core 1.172 supersedes the old transaction on load. Disconnect has no
    // successor, so retire its write authority before invoking reentrant abort listeners.
    const transaction = router._tx;
    router._tx = undefined;
    router._commitPromise?.resolve();
    router._commitPromise = undefined;
    router._preflight?.abort();
    transaction?.[0].abort();
    clearTimeout(router._pending?.[3]);
    router._pending = undefined;
    router.clearCache();
    for (const [, controller] of router._flights?.values() ?? []) controller.abort();
    router._flights?.clear();
  };
}

/**
 * Keeps a slot router in step with its parent: the slot's location takes the parent's path
 * params for the layouts they share, and invalidating the parent reloads the slot.
 */
export function linkSlotRouter(parent: AnyRouter, slot: AnyRouter) {
  const invalidateParent = parent.invalidate;
  parent.invalidate = (options) => {
    const done = invalidateParent(options);
    void slot.invalidate(options);
    return done;
  };
  const stop = parent.subscribe("onResolved", () => {
    const parentParams: Record<string, string> = parent.state.matches.at(-1)?.params ?? {};
    // Compare against where the slot is heading, so a reverted parent also reverts a pending slot load.
    const [routes, slotParams] = slot.getMatchedRoutes(slot.latestLocation.pathname) as unknown as [
      { fullPath: string }[],
      Record<string, string>,
    ];
    const leaf = routes.at(-1);
    if (leaf === undefined) return;
    const changed = Object.keys(slotParams).some(
      (name) => name in parentParams && parentParams[name] !== slotParams[name],
    );
    if (!changed) return;
    const params = { ...slotParams };
    for (const name of Object.keys(params)) {
      if (name in parentParams) params[name] = parentParams[name]!;
    }
    void slot.navigate({ to: leaf.fullPath, params, replace: true } as never);
  });
  return () => {
    parent.invalidate = invalidateParent;
    stop();
  };
}

/** Globals router-core needs that a non-browser runtime may lack. */
export function missingRuntimeGlobals() {
  const globals = globalThis as Record<string, unknown>;
  return ["URL", "URLSearchParams", "AbortController", "queueMicrotask", "self"].filter(
    (name) => globals[name] === undefined,
  );
}
