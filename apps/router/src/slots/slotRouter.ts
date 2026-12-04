import type { AnyRoute } from "@tanstack/router-core";
import type { ComponentType } from "react";
import { ownOptions } from "../middleware/compose";
import { createRouter, type AnyNitroRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { linkSlotRouter } from "../router/runtime";

/** A generated slot: its layout's route id, its name, its route tree and its default screen. */
export type SlotDefinition = readonly [
  layoutId: string,
  name: string,
  routeTree: AnyRoute,
  Default: ComponentType | undefined,
];

/** A slot attached to a router. */
export interface AttachedSlot {
  router: AnyNitroRouter;
  layoutId: string;
  /** How many matches, from `__root` to the layout, come before the slot's own routes. */
  depth: number;
}

const childrenOf = (route: AnyRoute) =>
  route.children === undefined ? [] : (Object.values(route.children as object) as AnyRoute[]);

/** `__root` down to `id`, in the router's route tree. */
function chainTo(router: AnyNitroRouter, id: string): AnyRoute[] {
  const routes = router.routesById as Record<string, AnyRoute>;
  const chain: AnyRoute[] = [];
  for (let route: AnyRoute | undefined = routes[id]; route !== undefined; route = route.parentRoute as AnyRoute) {
    chain.unshift(route);
    if (route.isRoot) break;
  }
  if (chain[0]?.isRoot !== true) throw new Error(`The slot layout "${id}" is not a route of this app.`);
  return chain;
}

/**
 * Creates a router for each generated slot over the app router's outlet tree. A slot router's
 * routes sit under copies of `__root` and the slot's layouts, so every slot navigation runs
 * global and layout middleware before the slot's own; a redirect it throws goes to the app router.
 */
export function attachSlots(router: AnyNitroRouter, slots: readonly SlotDefinition[]) {
  if (slots.length === 0 || Object.keys(router.slots).length > 0) return;
  for (const [layoutId, name, routeTree, Default] of slots) {
    const chain = chainTo(router, layoutId);
    // Route objects belong to one tree, so the layouts are copied with the options the app wrote.
    // An unmatched slot location shows the slot's default.tsx, not the app's not-found screen.
    const rootOptions = {
      ...ownOptions(chain[0]!.options),
      ...(Default === undefined ? {} : { notFoundComponent: Default }),
    };
    let parent: AnyRoute = createRootRoute(rootOptions as never) as AnyRoute;
    const copies = [parent];
    for (const original of chain.slice(1)) {
      const above = parent;
      const { getParentRoute: _parent, ...options } = ownOptions(original.options);
      const copy = createRoute({ ...options, getParentRoute: () => above } as never) as AnyRoute;
      above.addChildren([copy]);
      copies.push(copy);
      parent = copy;
    }
    const layout = parent;
    const slotRoutes = childrenOf(routeTree);
    for (const route of slotRoutes) route.update({ getParentRoute: () => layout } as never);
    layout.addChildren(slotRoutes);
    router.outlets.addSlot(name, router.latestLocation.href);
    const slotRouter = createRouter({
      routeTree: copies[0]!,
      outlets: router.outlets,
      slot: name,
      context: router.options.context,
      navigationFixes: router.navigationFixes,
      defaultScreenOptions: router.defaultScreenOptions,
      ...(Default === undefined ? {} : { defaultNotFoundComponent: Default }),
    } as never) as unknown as AnyNitroRouter;
    linkSlotRouter(router, slotRouter);
    router.slots[name] = { router: slotRouter, layoutId, depth: chain.length };
  }
  router.outlets.onSlotRedirect = (href, state) => void router.navigate({ href, state, replace: true } as never);
  const navigate = router.navigate;
  router.navigate = ((options: { slot?: string }) => {
    if (options?.slot === undefined) return navigate(options as never);
    const { slot, ...rest } = options;
    const target = router.slots[slot];
    if (target === undefined) throw new Error(`No slot named "${slot}".`);
    return target.router.navigate(rest as never);
  }) as typeof navigate;
}
