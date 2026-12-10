import type { AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import { createContext, createElement, useContext, useState, type Context, type ReactNode } from "react";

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

/** The app's match scope, outside any native screen. */
export const MatchContext = createContext<MatchScope>({});

/**
 * The match context a subtree reads. Each native screen has its own, so a change to the app's
 * layout matches above the navigators doesn't re-render the components of every mounted screen:
 * React marks every reader of a changed context below its provider, even those a nearer
 * provider of the same context shields.
 */
const MatchRealmContext = createContext<Context<MatchScope>>(MatchContext);

/** The nearest match scope. */
export function useMatchScope(): MatchScope {
  return useContext(useContext(MatchRealmContext));
}

/** Provides `value` as the match scope of `children`, in the current screen's context. */
export function MatchScopeProvider({ value, children }: { value: MatchScope; children?: ReactNode }) {
  const context = useContext(MatchRealmContext);
  return createElement(context.Provider, { value }, children);
}

/** Gives `children`, a native screen's content, a match context of their own. */
export function ScreenMatchRealm({ children }: { children?: ReactNode }) {
  const [context] = useState(() => createContext<MatchScope>({}));
  return createElement(MatchRealmContext.Provider, { value: context }, children);
}

/**
 * Renders the native container a navigator layout's children show in. The app root provides it;
 * without it an `<Outlet />` renders the child route in place.
 */
export type RenderNavigator = (match: AnyRouteMatch, depth: number) => ReactNode | undefined;

export const NavigatorContext = createContext<RenderNavigator | null>(null);

/** Renders a named slot's native outlet. The app root provides it. */
export const SlotOutletContext = createContext<((name: string) => ReactNode) | null>(null);
