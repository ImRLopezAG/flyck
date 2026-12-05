// search-indexing — begin
import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import { hrefOf, type RouteTarget } from "../activity/target";
import { linkPolicy } from "../linking/routeLinking";
import { latestRouter, type AnyNitroRouter } from "../router/createRouter";
import type { SearchEntry } from "../specs/SearchIndex.nitro";
import { forgetIndexed, indexEntries } from "./connect";
import { toEntry, type RouteIndex, type SearchableInfo } from "./entry";
import { nativeSearchIndex } from "./native";

export type { RouteIndex, SearchableInfo };
/** A page the system search finds, as `spotlight.query` returns it. */
export type SearchResult = SearchEntry;

/** A page to index by hand: a typed route target and what the search shows for it. */
export type SpotlightIndexOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = string,
> = RouteTarget<TRouter, TTo> & SearchableInfo;

function required() {
  const native = nativeSearchIndex();
  if (native === undefined) throw new Error("nitro-router: search indexing needs nitro-router's native module.");
  return native;
}

/**
 * Indexes a page. A route its `linking` leaves out of deep links is refused, because a result
 * would open it. An entry whose `expires` has passed is not indexed.
 */
async function index<TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = string>(
  options: SpotlightIndexOptions<TRouter, TTo>,
): Promise<void> {
  const { title, description, keywords, thumbnail, expires, ...target } = options as SpotlightIndexOptions<
    AnyRouter,
    string
  >;
  const router = latestRouter() as AnyNitroRouter | undefined;
  const href = hrefOf(target, router);
  if (linkPolicy(router!.getMatchedRoutes(href.split(/[?#]/)[0]!)[0]).excluded) {
    throw new Error(`nitro-router: spotlight cannot index ${href}; its route sets linking: false.`);
  }
  required();
  const entry = toEntry(href, {
    title,
    ...(description === undefined ? {} : { description }),
    ...(keywords === undefined ? {} : { keywords }),
    ...(thumbnail === undefined ? {} : { thumbnail }),
    ...(expires === undefined ? {} : { expires }),
  });
  if (entry === undefined) {
    // An expired entry is gone, whether or not it was ever indexed.
    return remove(target as never);
  }
  return indexEntries([entry]);
}

/** Removes a page from the index. */
async function remove<TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = string>(
  target: RouteTarget<TRouter, TTo>,
): Promise<void> {
  const href = hrefOf(target as RouteTarget<AnyRouter, string>);
  const native = required();
  forgetIndexed([href]);
  return native.remove([href]);
}

/** Removes every page nitro-router indexed, such as when the user signs out. */
async function removeAll(): Promise<void> {
  const native = required();
  forgetIndexed();
  return native.removeAll();
}

/** Android: opens `href` as a tapped search result would, with the source `search`. Throws on iOS. */
function openResult(href: string): void {
  required().openResult(href);
}

/** Looks pages up by their words in nitro-router's own index. For tests; the system's search is the user's way in. */
async function query(text: string, limit = 20): Promise<SearchResult[]> {
  return required().query(text, limit);
}

/**
 * The system search index: CoreSpotlight on iOS and an AppSearch corpus on Android. Visited pages
 * are indexed by the routes' `index` option; these manage entries directly. A result opens through
 * `router.openUrl` with `source: 'search'`, so middleware, auth and biometrics apply.
 */
export const spotlight = { index, remove, removeAll, query, openResult };
// search-indexing — end
