import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import type { OutletEntry, OutletTree } from "../history/outletHistory";

type Hook = ((match: AnyRouteMatch) => void) | undefined;
interface Hooks {
  onEnter: Hook;
  onLeave: Hook;
}

/** Each route's own hooks, kept apart from router-core, which would fire them per location. */
const ownHooks = new WeakMap<AnyRoute, Hooks>();

function takeHooks(route: AnyRoute): Hooks {
  let hooks = ownHooks.get(route);
  if (hooks === undefined) {
    const options = route.options as { onEnter?: Hook; onLeave?: Hook };
    hooks = { onEnter: options.onEnter, onLeave: options.onLeave };
    ownHooks.set(route, hooks);
    options.onEnter = undefined;
    options.onLeave = undefined;
  }
  return hooks;
}

/** The matches an entry's screen shows: its own once committed, else those of the screen it replaces. */
const shownMatches = (entry: OutletEntry) =>
  (entry.status === "committed" ? entry.matches : entry.replacing?.matches) as readonly AnyRouteMatch[] | undefined;

/**
 * Fires `onEnter` when the first live entry matching a route appears and `onLeave` when the last
 * one is removed, so pushing over a screen or switching tabs never leaves it. Reads the entries
 * of the outlets `includes` selects. Returns a function that stops it.
 */
export function connectLifecycle(router: AnyRouter, tree: OutletTree, includes: (outlet: string) => boolean) {
  const hooks = new Map<string, Hooks>();
  for (const [id, route] of Object.entries(router.routesById as Record<string, AnyRoute>)) {
    hooks.set(id, takeHooks(route));
  }
  let live = new Map<string, AnyRouteMatch>();
  const update = () => {
    const next = new Map<string, AnyRouteMatch>();
    for (const [outlet, entries] of Object.entries(tree.snapshot().outlets)) {
      if (!includes(outlet)) continue;
      for (const entry of entries) {
        for (const match of shownMatches(entry) ?? []) next.set(match.routeId, match);
      }
    }
    const previous = live;
    live = next;
    for (const [id, match] of previous) if (!next.has(id)) hooks.get(id)?.onLeave?.(match);
    for (const [id, match] of next) if (!previous.has(id)) hooks.get(id)?.onEnter?.(match);
  };
  update();
  return tree.subscribe(update);
}
