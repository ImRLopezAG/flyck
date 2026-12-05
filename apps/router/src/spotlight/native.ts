// search-indexing — begin
import { loadHybrid } from "../native/hybrid";
import type { SearchIndex } from "../specs/SearchIndex.nitro";

let module: SearchIndex | null | undefined;

/** nitro-router's native search index, or undefined when the app's native project lacks it. */
export function nativeSearchIndex(options: { quiet?: boolean } = {}): SearchIndex | undefined {
  if (module === undefined) {
    module =
      loadHybrid<SearchIndex>("SearchIndex", (error) => {
        if (options.quiet !== true && process.env.NODE_ENV !== "production") {
          console.warn(
            "nitro-router: the native module is missing, so search indexing is off. Run nitro-ui prepare.",
            error,
          );
        }
      }) ?? null;
  }
  return module ?? undefined;
}
// search-indexing — end
