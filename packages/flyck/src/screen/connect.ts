import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import type { OutletEntry, OutletTree } from "../history/outletHistory";
import { focusedEntries } from "../native/events";
import { NOT_SECURE, resolveSecure, routeSecure, type SecureRequest } from "./options";
import { setSecureRequest } from "./state";

/**
 * What the visible screens of `matches` ask for. The leaf's own `secure` option wins over its
 * parents', the nearest one deciding.
 */
export function secureRequest(routes: Record<string, AnyRoute>, matches: readonly AnyRouteMatch[]): SecureRequest {
  for (let index = matches.length - 1; index >= 0; index--) {
    const option = routeSecure(routes, matches[index]!.routeId);
    if (option !== undefined) return resolveSecure(option);
  }
  return NOT_SECURE;
}

/** A slot's router and the layout it belongs to. */
interface SecureSlot {
  router: { routesById: unknown };
  layoutId: string;
}

const union = (a: SecureRequest, b: SecureRequest): SecureRequest => ({
  blockCapture: a.blockCapture || b.blockCapture,
  hideSwitcher: a.hideSwitcher || b.hideSwitcher,
});

/**
 * Asks the native module to keep each visible secure screen out of screenshots, recordings and
 * the app switcher, and lifts it when the screen is left. Screens in the slots of a visible
 * layout count too. Each router's request joins those of the app's other windows, so leaving
 * one window's secure screen keeps another's. The native module is not loaded until a secure
 * screen shows. Returns a function that stops it and drops this router's request.
 */
export function connectSecureScreens(
  router: AnyRouter,
  tree: OutletTree,
  includes: (outlet: string) => boolean,
  slots: () => Record<string, SecureSlot> = () => ({}),
) {
  const routes = router.routesById as Record<string, AnyRoute>;
  const owner = {};
  const update = () => {
    const snapshot = tree.snapshot();
    let request = NOT_SECURE;
    const shownRoutes = new Set<string>();
    for (const entry of focusedEntries(snapshot, includes) as OutletEntry[]) {
      const matches = entry.matches as readonly AnyRouteMatch[] | undefined;
      if (matches === undefined) continue;
      for (const match of matches) shownRoutes.add(match.routeId);
      request = union(request, secureRequest(routes, matches));
    }
    for (const [name, slot] of Object.entries(slots())) {
      if (!shownRoutes.has(slot.layoutId)) continue;
      for (const entry of focusedEntries(snapshot, (outlet) => outlet === name) as OutletEntry[]) {
        const matches = entry.matches as readonly AnyRouteMatch[] | undefined;
        if (matches === undefined) continue;
        request = union(request, secureRequest(slot.router.routesById as Record<string, AnyRoute>, matches));
      }
    }
    setSecureRequest(owner, request);
  };
  update();
  const stop = tree.subscribe(update);
  // A `secure` function can follow a setting: the app invalidates the router when it changes.
  const stopResolved = (
    router as { subscribe?: (event: "onResolved", listener: () => void) => () => void }
  ).subscribe?.("onResolved", update);
  return () => {
    stop();
    stopResolved?.();
    setSecureRequest(owner, undefined);
  };
}
