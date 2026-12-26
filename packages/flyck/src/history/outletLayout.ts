import { joinPaths, type AnyRoute } from "@tanstack/router-core";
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

interface RouteLike {
  id: string;
  fullPath: string;
  options: { navigator?: string; presentation?: string; tabOrder?: readonly string[]; caseSensitive?: boolean };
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

type Specificity = { score: number; skipped: number };

function moreSpecific(match: Specificity, best: Specificity | undefined) {
  return !best || match.score > best.score || (match.score === best.score && match.skipped < best.skipped);
}

/** Whether two texts are the same, ignoring letter case unless `caseSensitive`. */
const same = (a: string, b: string, caseSensitive: boolean) =>
  caseSensitive ? a === b : a.toLowerCase() === b.toLowerCase();

/**
 * Keep both possible positions after an optional segment until the suffix disambiguates them.
 * `caseSensitive` holds, per segment of `fullPath`, whether its static text matches exactly.
 */
function matchPath(fullPath: string, pathname: string, caseSensitive: readonly boolean[]) {
  const actual = segmentsOf(pathname);
  type Match = { score: number; skipped: number; params: Record<string, string> };
  let positions = new Map<number, Match>([[0, { score: 0, skipped: 0, params: {} }]]);
  for (const [position, segment] of segmentsOf(fullPath).entries()) {
    const exact = caseSensitive[position] ?? false;
    const next = new Map<number, Match>();
    const keep = (index: number, match: Match) => {
      if (moreSpecific(match, next.get(index))) next.set(index, match);
    };
    const param = /^(.*?)\{(-?)\$([^}]*)\}(.*)$/.exec(segment);
    const name = param?.[3] ?? (segment.startsWith("$") ? segment.slice(1) : undefined);
    const prefix = param?.[1] ?? "";
    const suffix = param?.[4] ?? "";
    const optional = param?.[2] === "-";
    for (const [index, { score, skipped, params }] of positions) {
      if (optional) keep(index, { score, skipped: skipped + 1, params });
      if (name === "") {
        keep(actual.length, {
          score: score + 1,
          skipped,
          params: { ...params, _splat: actual.slice(index).join("/") },
        });
        continue;
      }
      if (index >= actual.length) continue;
      let value: string;
      try {
        value = decodeURIComponent(actual[index]!);
      } catch {
        // An invalid URL escape must not crash outlet discovery before the router can reject it.
        continue;
      }
      if (name === undefined) {
        if (same(value, segment, exact)) keep(index + 1, { score: score + 4, skipped, params });
      } else if (
        value.length > prefix.length + suffix.length &&
        same(value.slice(0, prefix.length), prefix, exact) &&
        same(value.slice(value.length - suffix.length), suffix, exact)
      ) {
        keep(index + 1, {
          score: score + (optional ? 2 : 3),
          skipped,
          params: { ...params, [name]: value.slice(prefix.length, value.length - suffix.length) },
        });
      }
    }
    if (next.size === 0) return undefined;
    positions = next;
  }
  return positions.get(actual.length);
}

/**
 * Maps a route tree to outlets: `__root` is a stack holding modals unless it sets `navigator`,
 * each child of a `tabs` layout is a tab with its own stack, and a `split` tab is a stack whose
 * first screen is the sidebar.
 */
export function deriveOutletLayout(
  routeTree: AnyRoute,
  initialHref: string,
  { caseSensitive = false }: { caseSensitive?: boolean } = {},
): OutletLayout {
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

  // As router-core matches: each segment follows the `caseSensitive` of the route that adds it,
  // else the router's.
  const caseOf = new Map<RouteLike, boolean[]>();
  for (const route of routes) {
    const parent = parents.get(route);
    const inherited = parent === undefined ? [] : caseOf.get(parent)!;
    const added = segmentsOf(route.fullPath).length - inherited.length;
    const own = route.options.caseSensitive ?? caseSensitive;
    caseOf.set(route, [...inherited, ...Array.from({ length: Math.max(0, added) }, () => own)]);
  }
  const matchRoute = (route: RouteLike, pathname: string) => matchPath(route.fullPath, pathname, caseOf.get(route)!);

  const navigators: Record<string, NavigatorInfo> = {};
  const tabOf = new Map<RouteLike, string>();
  const tabRoutes: RouteLike[] = [];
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

  /** The route a pathname shows: the most specific match, the leaf among equal paths. */
  function routeAt(pathname: string) {
    let best: RouteLike | undefined;
    let bestMatch: Specificity | undefined;
    for (const route of routes) {
      const match = matchRoute(route, pathname);
      if (!match) continue;
      const tied = match.score === bestMatch?.score && match.skipped === bestMatch.skipped;
      // Among equal paths, the leaf wins over the layouts that share it.
      if (moreSpecific(match, bestMatch) || (tied && childrenOf(route).length === 0)) {
        best = route;
        bestMatch = match;
      }
    }
    return best;
  }

  // A launch URL can arrive after the router was constructed. Resolve the enclosing layout's
  // parameters again for that URL, including sibling tabs the user hasn't opened yet.
  function tabRoots(path: string, route: RouteLike | undefined) {
    const values = route && matchRoute(route, path)?.params;
    const ancestry = new Set<RouteLike>();
    for (let current = route; current; current = parents.get(current)) ancestry.add(current);
    return tabRoutes.map((tab) => {
      const params = ancestry.has(parents.get(tab)!) ? values : undefined;
      const parts = segmentsOf(tab.fullPath).map((segment) => {
        const optional = /\{-\$([^}]+)\}/.exec(segment);
        if (optional && params?.[optional[1]!] === undefined) return "";
        return segment.replace(/\{-?\$([^}]+)\}|^\$(.+)$/g, (token, braced, plain) => {
          const value = params?.[braced ?? plain];
          return value === undefined ? token : encodeURIComponent(value);
        });
      });
      return { id: tab.id, root: joinPaths(["/", ...parts]) };
    });
  }
  const initialPath = pathOf(initialHref)!;
  const initial = routeAt(initialPath);
  const tabs = tabRoots(initialPath, initial);
  const dynamicTabs = tabRoutes.some((tab) => tab.fullPath.includes("$"));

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

  const tabRouteOf = new Map(tabRoutes.map((tab) => [tab.id, tab]));
  /** Whether `path` is a tab's root, comparing each segment as its route matches it. */
  const isTabRoot = (tab: OutletDefinition, path: string) => {
    if (path === tab.root) return true;
    const route = tabRouteOf.get(tab.id)!;
    const expected = matchRoute(route, tab.root)?.params;
    const actual = matchRoute(route, path)?.params;
    if (expected === undefined || actual === undefined) return false;
    const names = Object.keys(expected);
    return names.length === Object.keys(actual).length && names.every((name) => expected[name] === actual[name]);
  };
  // An href with a search or hash has its own entry, and so has a first screen that carries one.
  const matchesTabRoot = (tab: OutletDefinition, href: string) =>
    href === pathOf(href) && tab.root === pathOf(tab.root) && isTabRoot(tab, href);

  function resolve(href: string) {
    const pathname = pathOf(href)!;
    const best = routeAt(pathname);
    const roots = dynamicTabs ? tabRoots(pathname, best) : tabs;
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
      if (outletOfRoute(route) !== home || roots.some((tab) => tab.id === home && isTabRoot(tab, prefix))) continue;
      ancestors.push(prefix);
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
    const initialTabHref = tabAbove(initial) ? initialHref : undefined;
    return {
      options: { tabs, resolve, initialTabHref, matchesTabRoot },
      layout: { kind: "tabs", tabs: tabIds, ...nested },
      navigators,
    };
  }
  return {
    options: { root: { id: ROOT_OUTLET, root: initialHref }, tabs, resolve, matchesTabRoot },
    layout:
      tabs.length === 0
        ? { kind: "stack", outlet: ROOT_OUTLET }
        : { kind: "stack", outlet: ROOT_OUTLET, tabs: tabIds, ...nested },
    navigators,
  };
}
