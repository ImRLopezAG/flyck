import { trimPathRight, type AnyRoute } from "@tanstack/router-core";
import type { NativeLayout } from "../native/reconciler";
import { pathOf, type OutletTreeOptions } from "./outletHistory";

/** The native container a navigator layout renders, keyed by its route id. */
export type NavigatorInfo = { kind: "stack" | "split"; outlet: string } | { kind: "tabs"; tabs: string[] };

export interface OutletLayout {
  /** Builds the outlet tree. */
  options: OutletTreeOptions;
  /** What the root navigation container shows, for the reconciler. */
  layout: NativeLayout;
  /** `__root`, every tabs layout and every tab, by route id. */
  navigators: Record<string, NavigatorInfo>;
}

/** The outlet of the root stack, which presents modals over everything. */
export const ROOT_OUTLET = "main";

interface RouteLike {
  id: string;
  fullPath: string;
  options: { navigator?: string; presentation?: string; tabOrder?: readonly string[] };
  children?: RouteLike[] | Record<string, RouteLike>;
  init(originalIndex: number): void;
}

const childrenOf = (route: RouteLike) => (route.children === undefined ? [] : Object.values(route.children));

/** A tab's name in `tabOrder`: the last segment of its route id, `/_tabs/updates` → `updates`. */
const tabName = (id: string) => id.slice(id.lastIndexOf("/") + 1);

/**
 * Sorts tab route ids by a tabs layout's `tabOrder`. Tabs it does not name keep their file order,
 * after the named ones.
 */
export function orderTabs(ids: readonly string[], order: readonly string[] | undefined): string[] {
  if (order === undefined) return [...ids];
  const rank = (id: string) => {
    const index = order.indexOf(tabName(id));
    return index === -1 ? order.length : index;
  };
  return ids
    .map((id, index) => ({ id, index }))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.index - b.index)
    .map((entry) => entry.id);
}

const segmentsOf = (path: string) => path.split("/").filter((segment) => segment !== "");

/** How specifically a route's full path matches a pathname, or -1. Static segments beat params. */
function score(fullPath: string, pathname: string) {
  const pattern = segmentsOf(fullPath);
  const actual = segmentsOf(pathname);
  let total = 0;
  for (const [index, segment] of pattern.entries()) {
    if (segment === "$") return total + 1;
    if (index >= actual.length) return -1;
    if (segment.startsWith("$") || segment.startsWith("{")) total += 2;
    else if (decodeURIComponent(actual[index]!) === segment) total += 3;
    else return -1;
  }
  return pattern.length === actual.length ? total : -1;
}

/**
 * Maps a route tree to outlets: `__root` is a stack holding modals unless it sets `navigator`,
 * each child of a `tabs` layout is a tab with its own stack, and a `split` tab is a stack whose
 * first screen is the sidebar.
 */
export function deriveOutletLayout(routeTree: AnyRoute, initialHref: string): OutletLayout {
  const root = routeTree as unknown as RouteLike;
  const parents = new Map<RouteLike, RouteLike>();
  const routes: RouteLike[] = [];
  // Router-core initialises routes when the router is built; the outlets are needed before that.
  const visit = (route: RouteLike, index: number) => {
    route.init(index);
    routes.push(route);
    for (const [childIndex, child] of childrenOf(route).entries()) {
      parents.set(child, route);
      visit(child, childIndex);
    }
  };
  visit(root, 0);

  const navigators: Record<string, NavigatorInfo> = {};
  const tabOf = new Map<RouteLike, string>();
  const tabs: { id: string; root: string }[] = [];
  const rootIsTabs = root.options.navigator === "tabs";
  for (const route of routes) {
    const parent = parents.get(route);
    if (route !== root && parent?.options.navigator === "tabs") {
      tabOf.set(route, route.id);
      tabs.push({ id: route.id, root: trimPathRight(route.fullPath) || "/" });
      navigators[route.id] = { kind: route.options.navigator === "split" ? "split" : "stack", outlet: route.id };
    }
    if (route.options.navigator === "tabs") {
      if (Object.values(navigators).some((info) => info.kind === "tabs")) {
        throw new Error(`Only one tabs layout is supported; "${route.id}" is a second one.`);
      }
      navigators[route.id] = {
        kind: "tabs",
        tabs: orderTabs(
          childrenOf(route).map((child) => child.id),
          route.options.tabOrder,
        ),
      };
    }
  }
  if (!rootIsTabs) {
    navigators[root.id] = { kind: root.options.navigator === "split" ? "split" : "stack", outlet: ROOT_OUTLET };
  }

  /** The route a pathname shows: the most specific match, the leaf among equal paths. */
  function routeAt(pathname: string) {
    let best: RouteLike | undefined;
    let bestScore = -1;
    for (const route of routes) {
      const value = score(route.fullPath, pathname);
      // Among equal paths, the leaf wins over the layouts that share it.
      if (value > bestScore || (value === bestScore && value !== -1 && childrenOf(route).length === 0)) {
        best = route;
        bestScore = value;
      }
    }
    return best;
  }

  /** The tab a route is declared under, if any. */
  const tabAbove = (route: RouteLike | undefined) => {
    for (let current = route; current !== undefined; current = parents.get(current)) {
      const tab = tabOf.get(current);
      if (tab !== undefined) return tab;
    }
    return undefined;
  };

  const isModal = (route: RouteLike | undefined) => {
    const presentation = route?.options.presentation;
    return presentation === "modal" || presentation === "sheet" || presentation === "fullScreen";
  };

  /** The outlet a screen route goes to, ignoring presentation. */
  const outletOfRoute = (route: RouteLike | undefined) => tabAbove(route) ?? (rootIsTabs ? tabs[0]!.id : ROOT_OUTLET);

  function resolve(href: string) {
    const pathname = pathOf(href)!;
    const best = routeAt(pathname);
    const modal = isModal(best);
    const outlet = modal && !rootIsTabs ? ROOT_OUTLET : outletOfRoute(best);
    // The screens a deep link builds beneath its target: each shorter path that is a screen of
    // its own in the same outlet, such as a stack's index route beneath its detail.
    const ancestors: string[] = [];
    const home = modal ? outletOfRoute(best) : outlet;
    const segments = segmentsOf(pathname);
    for (let length = 0; length < segments.length; length++) {
      const prefix = `/${segments.slice(0, length).join("/")}`;
      const route = routeAt(prefix);
      if (route === undefined || childrenOf(route).length > 0 || isModal(route)) continue;
      if (outletOfRoute(route) !== home || tabs.some((tab) => tab.id === home && tab.root === prefix)) continue;
      ancestors.push(prefix);
    }
    return { outlet, ancestors, modal, tab: modal ? tabAbove(best) : undefined };
  }

  const tabsLayout = Object.values(navigators).find((info) => info.kind === "tabs");
  if (tabsLayout?.kind === "tabs") {
    const position = new Map(tabsLayout.tabs.map((id, index) => [id, index]));
    tabs.sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
  }
  const tabIds = tabs.map((tab) => tab.id);
  if (rootIsTabs) {
    return { options: { tabs, resolve }, layout: { kind: "tabs", tabs: tabIds }, navigators };
  }
  return {
    options: { root: { id: ROOT_OUTLET, root: initialHref }, tabs, resolve },
    layout:
      tabs.length === 0 ? { kind: "stack", outlet: ROOT_OUTLET } : { kind: "stack", outlet: ROOT_OUTLET, tabs: tabIds },
    navigators,
  };
}
