// links — begin
/** A route's `linking` option: `false` leaves it out of deep links, `{ universal: true }` accepts web links. */
export type RouteLinking = false | { universal: true };

interface RouteWithLinking {
  options?: { linking?: unknown };
}

/** What a route chain allows: custom-scheme links reach it unless excluded, web links only if it opted in. */
export interface LinkPolicy {
  /** Whether `linking: false` excludes the route from every deep link. */
  excluded: boolean;
  /** Whether web links (universal links and App Links) may open the route. */
  universal: boolean;
}

/**
 * The policy of a route chain, root first: the nearest route from the leaf up that sets `linking`
 * decides, so a layout's setting covers its children until one of them sets its own.
 */
export function linkPolicy(chain: readonly RouteWithLinking[]): LinkPolicy {
  for (let index = chain.length - 1; index >= 0; index--) {
    const linking = chain[index]!.options?.linking;
    if (linking === false) return { excluded: true, universal: false };
    if (typeof linking === "object" && linking !== null && (linking as { universal?: unknown }).universal === true) {
      return { excluded: false, universal: true };
    }
  }
  return { excluded: false, universal: false };
}

/** Whether a URL is a web link, which only routes that opted in accept. */
export const isWebUrl = (url: string) => /^https?:\/\//i.test(url);

/** Whether a URL of the given kind may open a route with `policy`. */
export const acceptsLink = (policy: LinkPolicy, url: string) => (isWebUrl(url) ? policy.universal : !policy.excluded);
// links — end
