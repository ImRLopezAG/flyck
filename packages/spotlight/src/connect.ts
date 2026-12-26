import type { AnyRoute } from "@tanstack/router-core";
import type { AnyFlyck } from "flyck";
import { linkPolicy } from "flyck/kit";
import { toEntry, type RouteIndex, type SearchableInfo } from "./entry";
import { nativeSearchIndex } from "./native";

/** Each indexed href's last entry, so a page visited again unchanged is not sent to the system twice. */
const sent = new Map<string, { signature: string; done: Promise<void> }>();

/** Forgets what was indexed, so the next visit sends the entry again. No hrefs forgets all. */
export function forgetIndexed(hrefs?: readonly string[]) {
  if (hrefs === undefined) sent.clear();
  else for (const href of hrefs) sent.delete(href);
}

/** Indexes entries once each, unless they match what was last sent. */
export function indexEntries(entries: readonly import("./specs/SearchIndex.nitro").SearchEntry[]) {
  const native = nativeSearchIndex({ quiet: true });
  if (native === undefined) return Promise.resolve();
  const waiting: Promise<void>[] = [];
  const signatures = new Map<(typeof entries)[number], string>();
  const selected = new Set<string>();
  const fresh = entries.filter((entry) => {
    const signature = JSON.stringify(entry);
    const previous = sent.get(entry.href);
    if (previous?.signature === signature) {
      waiting.push(previous.done);
      return false;
    }
    if (selected.has(signature)) return false;
    selected.add(signature);
    signatures.set(entry, signature);
    return true;
  });
  if (fresh.length > 0) {
    const done = native.index([...fresh]).catch((error: unknown) => {
      for (const entry of fresh) {
        if (sent.get(entry.href)?.done === done) sent.delete(entry.href);
      }
      throw error;
    });
    for (const entry of fresh) sent.set(entry.href, { signature: signatures.get(entry)!, done });
    waiting.push(done);
  }
  return Promise.all(waiting).then(() => {});
}

function warn(error: unknown) {
  if (process.env.NODE_ENV !== "production") console.warn("flyck: search indexing failed.", error);
}

/** Whether the route or a layout above it sets `index: false`, which keeps its whole subtree out. */
function optedOut(chain: readonly AnyRoute[]): boolean {
  return chain.some((route) => (route.options as { index?: unknown }).index === false);
}

/** The title a route's `screen` option sets as a plain string, the default for a page with no `index` function. */
function screenTitle(route: AnyRoute): string | undefined {
  const screen = (route.options as { screen?: unknown }).screen;
  if (typeof screen !== "object" || screen === null) return undefined;
  const { title, headerTitle } = screen as { title?: unknown; headerTitle?: unknown };
  if (typeof title === "string") return title;
  return typeof headerTitle === "string" ? headerTitle : undefined;
}

/**
 * Adds every page the user visits to the system search index: the leaf route's `index` function
 * describes it, and without one a title the route's `screen` option sets is used. A route with
 * `index: false` (or under one), a route its `linking` leaves out of deep links, and a page
 * that is not loaded are left out. Returns a function that disconnects it.
 */
export function connectSearchIndexing(router: AnyFlyck): () => void {
  return router.subscribe("onResolved", () => {
    // Automatic indexing stays quiet without the native module; a direct `spotlight` call says so.
    if (nativeSearchIndex({ quiet: true }) === undefined) return;
    const match = router.state.matches.at(-1);
    if (match === undefined || match.status !== "success" || match.routeId === "__root__") return;
    const route = router.routesById[match.routeId] as AnyRoute | undefined;
    if (route === undefined) return;
    // Only the pathname: search and hash can carry secrets such as a reset token.
    const { pathname } = router.state.location;
    const chain = router.getMatchedRoutes(pathname)[0];
    if (optedOut(chain) || linkPolicy(chain).excluded) return;
    let info: SearchableInfo | false | undefined;
    try {
      const option = (route.options as { index?: RouteIndex }).index;
      if (typeof option === "function") info = option({ params: match.params, loaderData: match.loaderData });
      else {
        const title = screenTitle(route);
        info = title === undefined ? undefined : { title };
      }
    } catch (error) {
      warn(error);
      return;
    }
    if (info === false || info === undefined) return;
    const entry = toEntry(pathname, info);
    if (entry !== undefined) void indexEntries([entry]).catch(warn);
  });
}
