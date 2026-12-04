import { trimPathRight, type AnyRoute } from "@tanstack/router-core";
import type { NativeLayout } from "../native/reconciler";
import type { OutletTreeOptions } from "./outletHistory";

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
  options: { navigator?: string; presentation?: string };
  children?: RouteLike[] | Record<string, RouteLike>;
  init(originalIndex: number): void;
}

const childrenOf = (route: RouteLike) => (route.children === undefined ? [] : Object.values(route.children));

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
      navigators[route.id] = { kind: "tabs", tabs: childrenOf(route).map((child) => child.id) };
    }
  }
  if (!rootIsTabs) {
    navigators[root.id] = { kind: root.options.navigator === "split" ? "split" : "stack", outlet: ROOT_OUTLET };
  }

  function resolve(href: string) {
    const pathname = href.split(/[?#]/)[0]!;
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
    const presentation = best?.options.presentation;
    const modal = presentation === "modal" || presentation === "sheet";
    let outlet: string | undefined;
    if (!modal || rootIsTabs) {
      for (let route = best; route !== undefined && outlet === undefined; route = parents.get(route)) {
        outlet = tabOf.get(route);
      }
    }
    return { outlet: outlet ?? (rootIsTabs ? tabs[0]!.id : ROOT_OUTLET), ancestors: [] as string[], modal };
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
