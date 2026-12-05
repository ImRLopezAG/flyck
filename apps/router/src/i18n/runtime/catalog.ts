import type { CatalogMessages, I18nRuntimeConfig } from "../config";
import { builtInMessages } from "./builtin";

/** A promise React's `use` can read synchronously once it has settled. */
export type CatalogThenable = Promise<CatalogMessages> & {
  status?: "fulfilled" | "rejected";
  value?: CatalogMessages;
  reason?: unknown;
};

const catalogs = new Map<string, CatalogThenable>();

/**
 * Loads a locale's catalog once per process or page, over nitro-router's own translations.
 * Unsupported locales resolve to an empty catalog so every message renders its English literal.
 */
export function loadCatalog(config: I18nRuntimeConfig, locale: string): Promise<CatalogMessages> {
  const cached = catalogs.get(locale);

  if (cached) return cached;
  const loader = config.loaders[locale];

  const thenable: CatalogThenable = (loader ? loader() : Promise.resolve({})).then(
    (own) => {
      // The router's own texts sit beneath the app's catalog.
      const messages = { ...builtInMessages(locale), ...own };
      thenable.status = "fulfilled";
      thenable.value = messages;

      return messages;
    },
    (error: Error) => {
      // A failed load must be retryable on the next call.
      catalogs.delete(locale);
      thenable.status = "rejected";
      thenable.reason = error;

      throw error;
    },
  );

  catalogs.set(locale, thenable);

  return thenable;
}

/** Drops loaded catalogs so tests can observe a fresh page load. */
export function resetCatalogs() {
  catalogs.clear();
}
