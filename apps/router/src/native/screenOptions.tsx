import type { AnyRoute, AnyRouteMatch } from "@tanstack/router-core";
import { createContext, useContext, useLayoutEffect, type ReactNode } from "react";
import type { Presentation, ScreenOptions } from "../router/augment";
import { MatchContext, type MatchScope } from "../router/context";

/** How a modal or sheet route is presented: a full page sheet, or a sheet resting at half height. */
const presentations: Record<Presentation, ScreenOptions> = {
  card: {},
  modal: { presentation: "modal" },
  sheet: { presentation: "modal", sheetAllowedDetents: [0.5, 1], sheetGrabberVisible: true },
};

/** Options whose values render views; they render inside the route's match context. */
const RENDERED_OPTIONS = ["headerLeft", "headerRight", "headerTitle", "tabBarIcon"];

type RouteScreenOptions = {
  screen?: ScreenOptions | ((args: { params: unknown; loaderData: unknown }) => ScreenOptions);
  screenOptions?: ScreenOptions;
  presentation?: Presentation;
};

const optionsOf = (routes: Record<string, AnyRoute>, id: string | undefined) =>
  (id === undefined ? undefined : routes[id]?.options) as RouteScreenOptions | undefined;

/**
 * Wraps the options that render views so they read the screen's own matches: a `headerTitle`
 * calling `Route.useParams()` gets its route's params.
 */
export function inMatchScope(options: ScreenOptions, scope: MatchScope): ScreenOptions {
  const wrapped = { ...options };
  for (const key of RENDERED_OPTIONS) {
    const render = options[key];
    if (typeof render !== "function") continue;
    wrapped[key] = (props: object) => (
      <MatchContext.Provider value={scope}>{(render as (props: object) => ReactNode)(props)}</MatchContext.Provider>
    );
  }
  return wrapped;
}

/**
 * A route's `screen` options: its object, or what its function returns for the route's match.
 * Without a match yet, as for a tab never opened, the function gets no params or data.
 */
export function routeScreen(
  routes: Record<string, AnyRoute>,
  routeId: string | undefined,
  match?: AnyRouteMatch,
): ScreenOptions {
  const screen = optionsOf(routes, routeId)?.screen;
  if (typeof screen !== "function") return screen ?? {};
  return screen({ params: match?.params ?? {}, loaderData: match?.loaderData });
}

/**
 * A screen's options, lowest to highest precedence: its presentation, the navigator layout's
 * `screenOptions`, then the leaf route's `screen`. `useScreenOptions` applies over these.
 */
export function mergeScreenOptions(
  routes: Record<string, AnyRoute>,
  layoutId: string | undefined,
  matches: readonly AnyRouteMatch[],
  options: { modal?: boolean | undefined } = {},
): ScreenOptions {
  const leaf = matches.at(-1);
  const own = optionsOf(routes, leaf?.routeId)?.presentation ?? "card";
  // A redirect can present a card route as a modal.
  const presentation = options.modal === true && own === "card" ? "modal" : own;
  const merged = {
    ...presentations[presentation],
    ...optionsOf(routes, layoutId)?.screenOptions,
    ...routeScreen(routes, leaf?.routeId, leaf),
  };
  return inMatchScope(merged, { matches, routeId: leaf?.routeId });
}

/** Sets the options of the native screen rendering the current component. */
export const ScreenOptionsContext = createContext<((options: ScreenOptions) => void) | null>(null);

/**
 * Sets the current screen's options from component state, over the layout's and the route's.
 * Applied in a layout effect, so they show on the first frame.
 */
export function useScreenOptions(options: ScreenOptions): void {
  const setOptions = useContext(ScreenOptionsContext);
  const scope = useContext(MatchContext);
  if (setOptions === null) throw new Error("useScreenOptions must be used inside a nitro-router screen.");
  useLayoutEffect(() => {
    setOptions(inMatchScope(options, scope));
  });
}
