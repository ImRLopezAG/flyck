import type { RouterHistory } from "@tanstack/history";
import { RouterCore, type AnyRoute } from "@tanstack/router-core";
import { batch, createAtom } from "@tanstack/store";
import type { OutletTree } from "../history/outletHistory";

/** Nitro UI apps have no web origin; router-core still needs one to resolve hrefs. */
const APP_ORIGIN = "nitro://app";

export interface RouterCoreOptions {
  routeTree: AnyRoute;
  history: RouterHistory;
  context?: Record<string, unknown>;
}

export type AnyRouterCore = RouterCore<AnyRoute, "never", false, RouterHistory, Record<string, any>>;

/**
 * Creates a client-mode router. Without `isServer: false` router-core detects a server
 * (no `document`) and `navigate` does nothing; without `origin` it reads `window.origin`.
 */
export function createRouterCore(options: RouterCoreOptions): AnyRouterCore {
  return new RouterCore({ ...options, isServer: false, origin: APP_ORIGIN } as never, () => ({
    createMutableStore: createAtom,
    createReadonlyStore: createAtom,
    batch,
  }));
}

/**
 * Loads the router on every history change and records each resolved location's matches on
 * the outlet entry that navigation created. Returns a function that disconnects it.
 */
export function connectRouter(router: AnyRouterCore, tree: OutletTree) {
  const stopLoading = router.history.subscribe(router.load);
  const stopCommitting = router.subscribe("onResolved", ({ toLocation }) => {
    const key = toLocation.state.__TSR_key;
    if (key !== undefined) tree.commit(key, router.state.matches);
  });
  void router.load();
  return () => {
    stopLoading();
    stopCommitting();
  };
}

/**
 * Keeps a slot router in step with its parent: the slot's location takes the parent's path
 * params for the layouts they share, and invalidating the parent reloads the slot.
 */
export function linkSlotRouter(parent: AnyRouterCore, slot: AnyRouterCore) {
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
