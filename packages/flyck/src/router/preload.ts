import type { AnyRouter } from "@tanstack/router-core";

/** How a `Link` preloads its target: on press-in (`intent`), when it shows (`viewport`), or not. */
export type LinkPreload = "intent" | "viewport" | "render" | false | undefined;

/** The link's own `preload`, else the router's `defaultPreload`. */
export function preloadModeOf(router: AnyRouter, preload: unknown): LinkPreload {
  const mode = preload ?? (router.options as { defaultPreload?: unknown }).defaultPreload;
  return mode === "intent" || mode === "viewport" || mode === "render" ? mode : false;
}

/**
 * Starts loading a link's target, so its loaders run before the navigation does. A target
 * whose data is still fresh under the route's `preloadStaleTime` is not loaded again.
 */
export function preloadLink(router: AnyRouter, navigation: object) {
  // Router-core reports a failed preload itself; the navigation then loads again.
  void router.preloadRoute(navigation as never);
}
