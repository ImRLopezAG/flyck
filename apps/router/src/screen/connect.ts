import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import type { OutletEntry, OutletTree } from "../history/outletHistory";
import { focusedEntries } from "../native/events";
import { NOT_SECURE, resolveSecure, routeSecure, type SecureRequest } from "./options";
import { screenSecurityHost, setBlockingCapture } from "./state";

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

/**
 * Asks the native module to keep each visible secure screen out of screenshots, recordings and
 * the app switcher, and lifts it when the screen is left. The native module is not loaded until
 * a secure screen shows. Returns a function that stops it and lifts the restriction.
 */
export function connectSecureScreens(router: AnyRouter, tree: OutletTree, includes: (outlet: string) => boolean) {
  const routes = router.routesById as Record<string, AnyRoute>;
  let applied = NOT_SECURE;
  const apply = (next: SecureRequest) => {
    if (next.blockCapture === applied.blockCapture && next.hideSwitcher === applied.hideSwitcher) return;
    applied = next;
    setBlockingCapture(next.blockCapture);
    try {
      screenSecurityHost()?.setSecure(next.blockCapture, next.hideSwitcher);
    } catch (error) {
      console.error("nitro-router: securing the screen failed.", error);
    }
  };
  const update = () => {
    let request = NOT_SECURE;
    for (const entry of focusedEntries(tree.snapshot(), includes) as OutletEntry[]) {
      const matches = entry.matches as readonly AnyRouteMatch[] | undefined;
      if (matches === undefined) continue;
      const one = secureRequest(routes, matches);
      request = {
        blockCapture: request.blockCapture || one.blockCapture,
        hideSwitcher: request.hideSwitcher || one.hideSwitcher,
      };
    }
    apply(request);
  };
  update();
  const stop = tree.subscribe(update);
  return () => {
    stop();
    apply(NOT_SECURE);
  };
}
