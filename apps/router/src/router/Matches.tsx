import { instrumentationOf } from "./instrumentation";
import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import { Component, createContext, createElement, useContext, type ComponentType, type ReactNode } from "react";
import { useNetwork } from "../state/network";
import { OfflineError, offlineModeAt } from "../state/offline";
import { isNotFound, MatchContext, NavigatorContext } from "./context";
import { DefaultOffline } from "./defaults";
// permissions — begin
import { DefaultPermission } from "./defaults";
import { isMissingPermission, permissionRuntime } from "../permissions/runtime";
// permissions — end
import { useRouter, useRouterState } from "./hooks";

const DepthContext = createContext(0);

type RouteOptions = {
  component?: ComponentType;
  errorComponent?: ComponentType<{ error: unknown; reset: () => void }> | false | null;
  notFoundComponent?: ComponentType<{ data?: unknown }>;
  pendingComponent?: ComponentType;
  offlineComponent?: ComponentType;
  // permissions — begin
  permissionComponent?: ComponentType;
  // permissions — end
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

function renderNotFound(router: AnyRouter, matches: readonly AnyRouteMatch[], boundary: number) {
  const component = closest(router, matches, boundary, "notFoundComponent");
  const data = (matches[boundary]!.error as { data?: unknown } | undefined)?.data;
  return component ? createElement(component, { data }) : null;
}

function renderMatch(router: AnyRouter, matches: readonly AnyRouteMatch[], index: number, offline: boolean): ReactNode {
  const match = matches[index]!;
  const own = optionsOf(router, match);
  // Router-core marks the route that handles a `notFound()` as its boundary. The boundary still
  // renders its own component, and what its outlet would show becomes its not-found screen.
  const boundary = matches.findIndex((candidate, i) => i < index && isNotFound(candidate));
  if (boundary !== -1) return renderNotFound(router, matches, boundary);
  if (match.status === "notFound") return renderNotFound(router, matches, index);
  if (offline) {
    const mode = offlineModeAt(router, matches, index);
    if (mode === "block") {
      return createElement(closest(router, matches, index, "offlineComponent") ?? DefaultOffline);
    }
    if (mode === "error") {
      const component = closest(router, matches, index, "errorComponent");
      return component
        ? createElement(component, { error: new OfflineError(match.routeId), reset: () => void router.invalidate() })
        : null;
    }
  }
  // permissions — begin
  // A route missing a permission shows its `permissionComponent` instead of the error screen.
  const gate = permissionRuntime()?.gate;
  if (match.status === "error" && gate !== undefined && isMissingPermission(match.error)) {
    return createElement(gate, {
      key: match.error.permission,
      router,
      routeId: match.routeId,
      error: match.error,
      component: (closest(router, matches, index, "permissionComponent") ?? DefaultPermission) as never,
    });
  }
  // permissions — end
  if (match.status === "error") {
    const component = closest(router, matches, index, "errorComponent");
    return component ? createElement(component, { error: match.error, reset: () => void router.invalidate() }) : null;
  }
  if (match.status === "pending") {
    const component = closest(router, matches, index, "pendingComponent");
    return component ? createElement(component) : null;
  }
  if (!own.component) return createElement(Outlet);
  return createElement(ScreenErrorBoundary, {
    key: match.id,
    router,
    routeId: match.routeId,
    fallback: closest(router, matches, index, "errorComponent"),
    children: createElement(own.component),
  });
}

/**
 * Renders `matches` from `depth` down, each route inside its parent's `<Outlet />`. A screen
 * passes the matches its history entry committed; without them the router's current ones render.
 */
export function Matches({ matches, depth = 0 }: { matches?: readonly AnyRouteMatch[]; depth?: number }) {
  const router = useRouter();
  const offline = !useNetwork().isConnected;
  const scope = useContext(MatchContext);
  const live = useRouterState({ select: (state) => ((matches ?? scope.matches) ? undefined : state.matches) });
  const list = matches ?? scope.matches ?? live!;
  const match = list[depth];
  if (match === undefined) {
    // An outlet below a not-found boundary with no child match shows the boundary's not-found
    // screen, as does a slot whose location matches none of its routes.
    const boundary = list.findLastIndex((candidate, index) => index < depth && isNotFound(candidate));
    return boundary === -1 ? null : renderNotFound(router, list, boundary);
  }
  return (
    <MatchContext.Provider value={{ matches: list, routeId: match.routeId }}>
      <DepthContext.Provider value={depth}>{renderMatch(router, list, depth, offline)}</DepthContext.Provider>
    </MatchContext.Provider>
  );
}

/** Renders the child route of the route rendering it. */
export function Outlet() {
  const depth = useContext(DepthContext);
  const scope = useContext(MatchContext);
  const renderNavigator = useContext(NavigatorContext);
  const parent = scope.matches?.[depth];
  const navigator = parent === undefined ? undefined : renderNavigator?.(parent, depth);
  if (navigator !== undefined) return navigator;
  return <Matches matches={scope.matches} depth={depth + 1} />;
}

/** Reports render errors through the same route boundary that handles failed loaders. */
class ScreenErrorBoundary extends Component<
  {
    router: AnyRouter;
    routeId: string;
    children: ReactNode;
    fallback: RouteOptions["errorComponent"];
  },
  { failed: boolean; error?: unknown }
> {
  override state: { failed: boolean; error?: unknown } = { failed: false };
  static getDerivedStateFromError(error: unknown) {
    return { failed: true, error };
  }
  override componentDidCatch(error: unknown) {
    instrumentationOf(this.props.router)?.captureError(error, this.props.routeId, "errorComponent");
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    const fallback = this.props.fallback;
    return fallback
      ? createElement(fallback, {
          error: this.state.error,
          reset: () => {
            this.setState({ failed: false });
            void this.props.router.invalidate();
          },
        })
      : null;
  }
}
