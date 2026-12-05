// search-indexing — begin
import type { SearchEntry } from "../specs/SearchIndex.nitro";

/** What a route's `index` function returns for the page it is showing. */
export interface SearchableInfo {
  title: string;
  description?: string;
  keywords?: string[];
  /** An absolute path or `file://` URL of the result's image. */
  thumbnail?: string;
  /** A `Date`, or milliseconds since the epoch, after which the entry leaves the index. */
  expires?: Date | number;
}

/** A route's `index` option: `false` keeps it out of search, a function describes each visited page. */
export type RouteIndex<TParams = unknown, TLoaderData = unknown> =
  | false
  | ((args: { params: TParams; loaderData: TLoaderData | undefined }) => SearchableInfo | false | undefined);

/** The most characters of a title, description or keyword kept, so a loader's long text stays bounded. */
const MAX_TEXT = 500;
const MAX_KEYWORDS = 50;

const clip = (text: string) => (text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) : text);

/** The epoch milliseconds of an `expires` value, or undefined when it is none or not a valid time. */
function expiryOf(expires: Date | number | undefined): number | undefined {
  const at = expires instanceof Date ? expires.getTime() : expires;
  return typeof at === "number" && Number.isFinite(at) ? at : undefined;
}

/**
 * The native entry for a page, or undefined when it must not be indexed: no usable title, or an
 * `expires` already in the past.
 */
export function toEntry(href: string, info: SearchableInfo, now = Date.now()): SearchEntry | undefined {
  if (typeof info.title !== "string" || info.title.trim() === "") return undefined;
  const expiresAt = expiryOf(info.expires);
  if (expiresAt !== undefined && expiresAt <= now) return undefined;
  const keywords = (info.keywords ?? [])
    .filter((word): word is string => typeof word === "string" && word.trim() !== "")
    .slice(0, MAX_KEYWORDS)
    .map(clip);
  return {
    href,
    title: clip(info.title),
    keywords,
    ...(typeof info.description === "string" && info.description !== "" ? { description: clip(info.description) } : {}),
    ...(typeof info.thumbnail === "string" && info.thumbnail !== "" ? { thumbnail: info.thumbnail } : {}),
    ...(expiresAt === undefined ? {} : { expiresAt }),
  };
}
// search-indexing — end
