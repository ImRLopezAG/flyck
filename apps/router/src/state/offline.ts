import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import { subscribeNetwork } from "./network";

/** What a route does while the device is offline: show cached data, block, or fail with an error. */
export type OfflineMode = "cache" | "block" | "error";

/** What a route with `offline: 'error'` raises to its `errorComponent` while the device is offline. */
export class OfflineError extends Error {
  readonly offline = true as const;
  readonly routeId: string;

  constructor(routeId: string) {
    super(`The device is offline and "${routeId}" needs the network.`);
    this.name = "OfflineError";
    this.routeId = routeId;
  }
}

export const isOfflineError = (error: unknown): error is OfflineError => error instanceof OfflineError;

type OfflineOptions = { offline?: OfflineMode; navigator?: unknown };

const optionsOf = (router: AnyRouter, match: AnyRouteMatch) =>
  ((router.routesById as Record<string, AnyRoute>)[match.routeId]?.options ?? {}) as OfflineOptions;

/**
 * How the route at `index` behaves offline: the closest `offline` at or above it, and `cache`
 * when none is set. `__root` and layouts that render a native navigator keep their screen, so
 * only the routes a user reads show `block` and `error`.
 */
export function offlineModeAt(router: AnyRouter, matches: readonly AnyRouteMatch[], index: number): OfflineMode {
  const match = matches[index];
  if (match === undefined || match.routeId === "__root__" || optionsOf(router, match).navigator !== undefined) {
    return "cache";
  }
  for (let i = index; i >= 0; i--) {
    const mode = optionsOf(router, matches[i]!).offline;
    if (mode !== undefined) return mode;
  }
  return "cache";
}

/**
 * Loads the routes that blocked or failed offline again when the network returns, so `/feed`
 * shows fresh data without the user navigating. Returns a function that stops it.
 */
export function reloadOnReconnect(router: AnyRouter) {
  return subscribeNetwork((state, previous) => {
    if (!state.isConnected || previous.isConnected) return;
    const matches = router.state.matches;
    const reload = new Set(
      matches.filter((_, index) => offlineModeAt(router, matches, index) !== "cache").map((match) => match.id),
    );
    if (reload.size === 0) return;
    void router.invalidate({ filter: (match) => reload.has(match.id) });
  });
}
