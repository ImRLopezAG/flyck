import type { AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import { createContext, type ReactNode } from "react";

/** Whether a match renders its not-found screen. */
export const isNotFound = (match: AnyRouteMatch) =>
  match.status === "notFound" || (match as { _notFound?: boolean })._notFound === true;

export const RouterContext = createContext<AnyRouter | null>(null);

/**
 * The matches a screen renders from, and which of them the current subtree belongs to.
 * A screen passes the matches its history entry committed, so a blurred screen keeps showing
 * what it showed when it was on top. Without `matches` the router's current matches are used.
 */
export interface MatchScope {
  matches?: readonly AnyRouteMatch[] | undefined;
  /** The route id of the nearest match, or undefined for the leaf. */
  routeId?: string | undefined;
}

export const MatchContext = createContext<MatchScope>({});

/**
 * Renders the native container a navigator layout's children show in. The app root provides it;
 * without it an `<Outlet />` renders the child route in place.
 */
export type RenderNavigator = (match: AnyRouteMatch, depth: number) => ReactNode | undefined;

export const NavigatorContext = createContext<RenderNavigator | null>(null);

/** Renders a named slot's native outlet. The app root provides it. */
export const SlotOutletContext = createContext<((name: string) => ReactNode) | null>(null);
