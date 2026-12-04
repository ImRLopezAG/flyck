import type { AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import type { OutletTree } from "../history/outletHistory";
import type { SubscribableStore } from "../router/useSelector";

/**
 * Shows a navigation's screen before its data loads once router-core presents its pending
 * state while its loaders run, which it does after the route's `pendingMs` (0 pushes at once, `Infinity` always waits
 * for data). Until then the screen is not pushed, and the commit pushes it with data. Returns a
 * function that disconnects it.
 */
export function connectPending(router: AnyRouter, tree: OutletTree) {
  const matches = router.stores.matches as unknown as SubscribableStore<AnyRouteMatch[]>;
  const subscription = matches.subscribe((presented) => {
    // Middleware and `beforeLoad` may still redirect, so a screen shows only once loaders run.
    if (!presented.some((match) => match.status === "pending")) return;
    if (!presented.some((match) => match.isFetching === "loader")) return;
    const key = router.stores.location.get().state.__TSR_key;
    if (key !== undefined) tree.present(key, presented);
  });
  return () => subscription.unsubscribe();
}
