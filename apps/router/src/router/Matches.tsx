import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import { createContext, createElement, useContext, type ComponentType, type ReactNode } from "react";
import { MatchContext } from "./context";
import { useRouter, useRouterState } from "./hooks";

const DepthContext = createContext(0);

type RouteOptions = {
  component?: ComponentType;
  errorComponent?: ComponentType<{ error: unknown; reset: () => void }> | false | null;
  notFoundComponent?: ComponentType<{ data?: unknown }>;
  pendingComponent?: ComponentType;
};

const optionsOf = (router: AnyRouter, match: AnyRouteMatch) =>
  ((router.routesById as Record<string, AnyRoute>)[match.routeId]?.options ?? {}) as RouteOptions;

/** The closest route at or above `index` that defines `key`, else the router's default. */
function closest<K extends keyof RouteOptions>(
  router: AnyRouter,
  matches: readonly AnyRouteMatch[],
  index: number,
  key: K,
) {
  for (let i = index; i >= 0; i--) {
    const value = optionsOf(router, matches[i]!)[key];
    if (value) return value;
  }
  const defaults = router.options as Record<string, unknown>;
  const name = `default${key[0]!.toUpperCase()}${key.slice(1)}`;
  return defaults[name] as RouteOptions[K];
}

function renderMatch(router: AnyRouter, matches: readonly AnyRouteMatch[], index: number): ReactNode {
  const match = matches[index]!;
  const own = optionsOf(router, match);
  if (match.status === "notFound" || (match as { globalNotFound?: boolean }).globalNotFound) {
    const component = own.notFoundComponent ?? closest(router, matches, index - 1, "notFoundComponent");
    return component ? createElement(component, { data: (match.error as { data?: unknown } | undefined)?.data }) : null;
  }
  if (match.status === "error") {
    const component = closest(router, matches, index, "errorComponent");
    return component ? createElement(component, { error: match.error, reset: () => void router.invalidate() }) : null;
  }
  if (match.status === "pending") {
    const component = closest(router, matches, index, "pendingComponent");
    return component ? createElement(component) : null;
  }
  return own.component ? createElement(own.component) : createElement(Outlet);
}

/**
 * Renders `matches` from `depth` down, each route inside its parent's `<Outlet />`. A screen
 * passes the matches its history entry committed; without them the router's current ones render.
 */
export function Matches({ matches, depth = 0 }: { matches?: readonly AnyRouteMatch[]; depth?: number }) {
  const router = useRouter();
  const scope = useContext(MatchContext);
  const live = useRouterState({ select: (state) => state.matches });
  const list = matches ?? scope.matches ?? live;
  const match = list[depth];
  if (match === undefined) return null;
  return (
    <MatchContext.Provider value={{ matches: list, routeId: match.routeId }}>
      <DepthContext.Provider value={depth}>{renderMatch(router, list, depth)}</DepthContext.Provider>
    </MatchContext.Provider>
  );
}

/** Renders the child route of the route rendering it. */
export function Outlet() {
  const depth = useContext(DepthContext);
  const scope = useContext(MatchContext);
  return <Matches matches={scope.matches} depth={depth + 1} />;
}
