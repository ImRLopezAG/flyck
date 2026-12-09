/** Nitro UI apps have no web origin; the router resolves hrefs against this one. */
export const APP_ORIGIN = "nitro://app";

interface RouteMatcher {
  /** Router-core's: the matched branch, the raw params and the route found, if any. */
  getMatchedRoutes(pathname: string): readonly [unknown, unknown, unknown];
}

/**
 * `value` when it is an app href that matches a route, otherwise `/`. A `redirect` search param
 * comes from a URL anyone can open, so it must never point at another app or a page outside the
 * route tree. A target without a leading `/` (a relative href such as `settings`, or `?tab=1`)
 * is not resolved against the current screen: it returns `/` too.
 */
export function safeRedirect(router: RouteMatcher, value: unknown): string {
  if (typeof value !== "string" || !/^\/(?![/\\])/.test(value)) return "/";
  let url: URL;
  try {
    url = new URL(value, APP_ORIGIN);
  } catch {
    return "/";
  }
  if (`${url.protocol}//${url.host}` !== APP_ORIGIN) return "/";
  // Parsing drops tabs and newlines and resolves dot segments, so `/.//evil.com` comes out as
  // `//evil.com`, which another origin reads as a host: check the path again.
  if (!/^\/(?![/\\])/.test(url.pathname)) return "/";
  if (router.getMatchedRoutes(url.pathname)[2] === undefined) return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}
