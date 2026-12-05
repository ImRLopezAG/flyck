// search-indexing — begin
import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/SearchIndex";

/** One page in the system search index. */
export interface SearchEntry {
  /** The app href a result opens, such as `/notes/42`. It also identifies the entry. */
  href: string;
  title: string;
  description?: string;
  keywords: string[];
  /** An absolute path or `file://` URL of the result's image. */
  thumbnail?: string;
  /** When the entry leaves the index, in milliseconds since the epoch; undefined keeps it until removed. */
  expiresAt?: number;
}

/**
 * The system search index: CoreSpotlight on iOS and an AppSearch corpus on Android. A result's
 * tap reaches the app as an incoming URL with the source `search`. `NitroRouterSceneDelegate`
 * forwards a Spotlight continuation, and `NitroRouterActivity` a `dev.nitrorouter.SEARCH`
 * intent carrying the install's secret.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridSearchIndex" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridSearchIndex" },
})
export declare class SearchIndex extends HybridObject {
  public constructor();
  /** Adds the entries, replacing any that share an href. */
  index(entries: SearchEntry[]): Promise<void>;
  /** Removes the entries with these hrefs. */
  remove(hrefs: string[]): Promise<void>;
  /** Removes every entry nitro-router indexed. */
  removeAll(): Promise<void>;
  /**
   * Opens `href` the way a tapped search result does: the app's launch activity starts with a
   * `dev.nitrorouter.SEARCH` intent carrying the install's secret. Android's AppSearch has no
   * system result list to tap, so a test harness or an in-app search screen opens results this way.
   * iOS throws, since a Spotlight result is the system's to open.
   */
  openResult(href: string): void;
  /**
   * Looks the entries up by their words, without the system search UI. Expired entries are not
   * returned. A test harness uses it where the system search cannot be driven.
   */
  query(text: string, limit: number): Promise<SearchEntry[]>;
}
// search-indexing — end
