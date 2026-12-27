import { createMemoryHistory, parseHref, type RouterHistory } from "@tanstack/history";
import {
  RouterCore,
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
  joinPaths,
  trimPathRight,
  type AnyRoute,
  type RouterConstructorOptions,
  type TrailingSlashOption,
} from "@tanstack/router-core";
import type { NativeLayout } from "../native/reconciler";
import { pathOf, type OutletDefinition, type OutletTreeOptions } from "./outletHistory";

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

export type OutletRouterOptions = Omit<
  RouterConstructorOptions<AnyRoute, TrailingSlashOption, boolean, RouterHistory, Record<string, any>>,
  "history"
>;

const childrenOf = (route: AnyRoute): readonly AnyRoute[] => route.children ?? [];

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

function sameParams(a: Record<string, string>, b: Record<string, string>) {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
}

/**
 * Maps a route tree to outlets: `__root` is a stack holding modals unless it sets `navigator`,
 * each child of a `tabs` layout is a tab with its own stack, and a `split` tab is a stack whose
 * first screen is the sidebar.
 */
export function deriveOutletLayout(
  routeTree: AnyRoute,
  initialHref: string,
  routerOptions: OutletRouterOptions = {},
): OutletLayout {
  // Outlets supply the real router's history. Build the same matcher up front with a memory
  // history so resolving an outlet uses router-core's route ordering and raw parameters.
  const matcher = new RouterCore(
    {
      origin: "http://localhost",
      isServer: false,
      ...routerOptions,
      routeTree,
      history: createMemoryHistory({ initialEntries: [initialHref] }),
    },
    () => ({
      createMutableStore: createNonReactiveMutableStore,
      createReadonlyStore: createNonReactiveReadonlyStore,
      batch: (run) => run(),
    }),
  );
  const root = routeTree;
  const routes = Object.values(matcher.routesById);
  const parents = new Map<AnyRoute, AnyRoute>();
  for (const route of routes) {
    for (const child of childrenOf(route)) parents.set(child, route);
  }

  const navigators: Record<string, NavigatorInfo> = {};
  const tabOf = new Map<AnyRoute, string>();
  const tabRoutes: AnyRoute[] = [];
  const rootIsTabs = root.options.navigator === "tabs";
  for (const route of routes) {
    const parent = parents.get(route);
    if (route !== root && parent?.options.navigator === "tabs") {
      tabOf.set(route, route.id);
      navigators[route.id] = { kind: route.options.navigator === "split" ? "split" : "stack", outlet: route.id };
    }
    if (route.options.navigator === "tabs") {
      const children = childrenOf(route);
      const byId = new Map(children.map((child) => [child.id, child]));
      const ids = orderTabs([...byId.keys()], route.options.tabOrder);
      tabRoutes.push(...ids.map((id) => byId.get(id)!));
      navigators[route.id] = {
        kind: "tabs",
        tabs: ids,
      };
    }
  }
  if (!rootIsTabs) {
    navigators[root.id] = { kind: root.options.navigator === "split" ? "split" : "stack", outlet: ROOT_OUTLET };
  }

  function matchAt(pathname: string) {
    const [branch, params, route] = matcher.getMatchedRoutes(pathname);
    return { branch, params, route };
  }

  const pathnameOf = (href: string) => matcher.parseLocation(parseHref(href, undefined)).pathname;

  /** Generated stack entries use history paths, including any basepath stripped on input. */
  function historyPath(pathname: string) {
    const output = matcher.rewrite?.output;
    if (output === undefined) return pathname;
    const url = new URL(pathname, matcher.origin);
    const rewritten = output({ url });
    return typeof rewritten === "string" ? new URL(rewritten).pathname : (rewritten ?? url).pathname;
  }

  /** Router-core reports leftover path segments as a fuzzy match with a `**` parameter. */
  function sameRouteMatch(a: string, b: string) {
    const first = matchAt(a);
    const second = matchAt(b);
    return (
      first.route !== undefined &&
      first.route === second.route &&
      first.params["**"] === undefined &&
      second.params["**"] === undefined &&
      sameParams(first.params, second.params)
    );
  }

  /** Compare parsed paths by the winning route and its original parameter values. */
  function matchesPath(a: string, b: string) {
    if (a === b) return true;
    const first = pathnameOf(a);
    const second = pathnameOf(b);
    return first.toLowerCase() === second.toLowerCase() && sameRouteMatch(first, second);
  }

  // A launch URL can arrive after the router was constructed. Resolve the enclosing layout's
  // parameters again for that URL, including sibling tabs the user hasn't opened yet.
  function tabRoots({ branch, params }: ReturnType<typeof matchAt>) {
    return tabRoutes.map((tab) => {
      const values = branch.includes(parents.get(tab)!) ? params : undefined;
      const parts = segmentsOf(tab.fullPath).map((segment) => {
        const optional = /\{-\$([^}]+)\}/.exec(segment);
        if (optional && values?.[optional[1]!] === undefined) return "";
        return segment.replace(/\{-?\$([^}]+)\}|^\$(.+)$/g, (token, braced, plain) => {
          const value = values?.[braced ?? plain];
          return value === undefined ? token : encodeURIComponent(value);
        });
      });
      return { id: tab.id, root: historyPath(joinPaths(["/", ...parts])) };
    });
  }
  const initial = matchAt(matcher.latestLocation.pathname);
  const tabs = tabRoots(initial);
  const dynamicTabs = tabRoutes.some((tab) => tab.fullPath.includes("$"));

  /** The tab a route is declared under, if any. */
  const tabAbove = (route: AnyRoute | undefined) => {
    for (let current = route; current !== undefined; current = parents.get(current)) {
      const tab = tabOf.get(current);
      if (tab !== undefined) return tab;
    }
    return undefined;
  };

  const isModal = (route: AnyRoute | undefined) => {
    const presentation = route?.options.presentation;
    return presentation === "modal" || presentation === "sheet" || presentation === "fullScreen";
  };

  /** The outlet a screen route goes to, ignoring presentation. */
  const outletOfRoute = (route: AnyRoute | undefined) => tabAbove(route) ?? (rootIsTabs ? tabs[0]!.id : ROOT_OUTLET);

  const isTabRoot = (tab: OutletDefinition, path: string) =>
    trimPathRight(tab.root) === trimPathRight(path) || sameRouteMatch(pathnameOf(tab.root), pathnameOf(path));

  // An href with a search or hash has its own entry, and so has a first screen that carries one.
  const matchesTabRoot = (tab: OutletDefinition, href: string) =>
    href === pathOf(href) && tab.root === pathOf(tab.root) && isTabRoot(tab, href);

  function resolve(href: string) {
    const location = parseHref(href, undefined);
    const { pathname } = matcher.parseLocation(location);
    const found = matchAt(pathname);
    // Segments left over past a route are a path the router shows as not found, not that route.
    const match = found.params["**"] === undefined ? found : { branch: [], params: {}, route: undefined };
    const best = match.route;
    const roots = dynamicTabs ? tabRoots(match) : tabs;
    const modal = isModal(best);
    const outlet = modal && !rootIsTabs ? ROOT_OUTLET : outletOfRoute(best);
    // The screens a deep link builds beneath its target: each shorter path that is a screen of
    // its own in the same outlet, such as a stack's index route beneath its detail.
    const ancestors: string[] = [];
    const home = modal ? outletOfRoute(best) : outlet;
    const segments = segmentsOf(pathname);
    const historySegments = matcher.rewrite ? undefined : segmentsOf(location.pathname);
    for (let length = 0; length < segments.length; length++) {
      const prefix = `/${segments.slice(0, length).join("/")}`;
      const { route, params } = matchAt(prefix);
      if (params["**"] !== undefined || route === undefined || childrenOf(route).length > 0 || isModal(route)) continue;
      if (outletOfRoute(route) !== home) continue;
      // Keep the original encoding when the history prefix still parses to this route path.
      const encoded = historySegments && `/${historySegments.slice(0, length).join("/")}`;
      const ancestor =
        encoded && (encoded === prefix || pathnameOf(encoded) === prefix) ? encoded : historyPath(prefix);
      if (roots.some((tab) => tab.id === home && isTabRoot(tab, ancestor))) continue;
      ancestors.push(ancestor);
    }
    const layout = dynamicTabs && tabRoutes.find((tab) => tab.id === home);
    const resolvedRoots = layout
      ? roots.filter((_, index) => parents.get(tabRoutes[index]!) === parents.get(layout))
      : undefined;
    return { outlet, ancestors, modal, tab: modal ? tabAbove(best) : undefined, tabRoots: resolvedRoots };
  }

  const tabIds = tabs.map((tab) => tab.id);
  const parentsByTab: Record<string, string> = {};
  for (const tab of tabRoutes) {
    const parentTab = tabAbove(parents.get(tab));
    if (parentTab !== undefined) parentsByTab[tab.id] = parentTab;
  }
  const nested = Object.keys(parentsByTab).length ? { parentsByTab } : {};
  if (rootIsTabs) {
    const initialTabHref = tabAbove(initial.route) ? initialHref : undefined;
    return {
      options: { tabs, resolve, initialTabHref, matchesTabRoot, matchesPath },
      layout: { kind: "tabs", tabs: tabIds, ...nested },
      navigators,
    };
  }
  return {
    options: { root: { id: ROOT_OUTLET, root: initialHref }, tabs, resolve, matchesTabRoot, matchesPath },
    layout:
      tabs.length === 0
        ? { kind: "stack", outlet: ROOT_OUTLET }
        : { kind: "stack", outlet: ROOT_OUTLET, tabs: tabIds, ...nested },
    navigators,
  };
}
