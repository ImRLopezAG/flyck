import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import { instrumentationOf } from "../router/instrumentation";
import type { OutletEntry, OutletTree, OutletTreeSnapshot } from "../history/outletHistory";

type FocusHook = (() => void) | undefined;

/**
 * The entries whose screens are on top and visible: each visible outlet's top committed entry,
 * or the screen a pending replace keeps showing. `includes` selects the visible outlets.
 */
export function focusedEntries(snapshot: OutletTreeSnapshot, includes: (outlet: string) => boolean) {
  const focused: OutletEntry[] = [];
  for (const [outlet, entries] of Object.entries(snapshot.outlets)) {
    if (!includes(outlet)) continue;
    for (let index = entries.length - 1; index >= 0; index--) {
      const entry = entries[index]!;
      const shown = entry.status === "committed" ? entry : entry.replacing;
      if (shown === undefined) continue;
      // The root stack's tabs screen is not a route; the focused tab's top entry stands for it.
      if (shown.host !== true) focused.push(shown);
      break;
    }
  }
  return focused;
}

type TabPressHook = ((event: { preventDefault: () => void }) => void) | undefined;

/** Whether the tab route `tabRouteId` sets `onTabPress`. */
export const hasTabPress = (router: AnyRouter, tabRouteId: string) =>
  typeof (router.routesById as Record<string, AnyRoute>)[tabRouteId]?.options?.onTabPress === "function";

/**
 * The tab navigator's `tabPress` listener for one tab: runs the tab route's `onTabPress`, whose
 * `preventDefault()` cancels the tap natively. A hook that throws is reported and lets the tap through.
 */
export function tabPressListener(router: AnyRouter, tabRouteId: string) {
  return (event: { preventDefault: () => void }) => {
    const options = (router.routesById as Record<string, AnyRoute>)[tabRouteId]?.options as
      | { onTabPress?: TabPressHook }
      | undefined;
    let prevented = false;
    try {
      options?.onTabPress?.({ preventDefault: () => (prevented = true) });
    } catch (error) {
      console.error(`flyck: onTabPress of ${tabRouteId} threw.`, error);
      return;
    }
    if (prevented) event.preventDefault();
  };
}

const leafOf = (entry: OutletEntry) => (entry.matches as readonly AnyRouteMatch[] | undefined)?.at(-1);

/**
 * Fires each route's `onFocus` when a screen of it becomes a visible top screen, and `onBlur`
 * when it stops being one, including on tab switches. A screen under a pushed screen stays
 * mounted but blurred. Returns a function that stops it.
 */
export function connectFocus(router: AnyRouter, tree: OutletTree, includes: (outlet: string) => boolean) {
  const routes = router.routesById as Record<string, AnyRoute>;
  // A hook that throws is reported and does not stop the other screens' hooks.
  const run = (routeId: string, name: "onFocus" | "onBlur") => {
    try {
      (routes[routeId]?.options as Record<string, FocusHook> | undefined)?.[name]?.();
    } catch (error) {
      console.error(`flyck: ${name} of ${routeId} threw.`, error);
    }
  };
  let focused = new Map<string, string>();
  const update = () => {
    const next = new Map<string, string>();
    for (const entry of focusedEntries(tree.snapshot(), includes)) {
      const leaf = leafOf(entry);
      if (leaf !== undefined) next.set(entry.nativeKey, leaf.routeId);
    }
    const previous = focused;
    focused = next;
    for (const [key, routeId] of previous)
      if (next.get(key) !== routeId) {
        instrumentationOf(router)?.blur(key);
        run(routeId, "onBlur");
      }
    for (const entry of focusedEntries(tree.snapshot(), includes)) {
      const leaf = leafOf(entry);
      if (leaf !== undefined && previous.get(entry.nativeKey) !== leaf.routeId) {
        instrumentationOf(router)?.focus(entry, leaf);
        run(leaf.routeId, "onFocus");
      }
    }
  };
  update();
  return tree.subscribe(update);
}
