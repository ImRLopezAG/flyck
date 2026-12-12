import type { AnyRoute } from "@tanstack/router-core";

/** What a route's `a11y` option sets for its screen, and for the screens of its children. */
export interface A11yOptions {
  /**
   * What the screen reader says when the screen shows: a string, a function of the route's params,
   * loader data and screen title, or `false` for nothing. Without it the screen's title.
   */
  announce?: string | false | ((args: { params: never; loaderData: unknown; title: string | undefined }) => string);
  /**
   * Where screen reader focus lands: the navigation bar's title, the screen's first element, or
   * nowhere.
   * @defaultValue "header"
   */
  focus?: "header" | "firstElement" | "none";
  /** The largest text scale `useScaledFontSize` applies on this screen, such as `1.6`. */
  maxFontScale?: number;
}

/** The `a11y` option of a route, undefined for an unknown id or a route that sets none. */
export const routeA11y = (routes: Record<string, AnyRoute>, routeId: string | undefined): A11yOptions | undefined =>
  routeId === undefined ? undefined : (routes[routeId]?.options as { a11y?: A11yOptions } | undefined)?.a11y;
