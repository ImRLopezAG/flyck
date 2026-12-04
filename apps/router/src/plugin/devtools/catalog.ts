import type { DevtoolsCatalog } from "../../devtools/protocol";

/**
 * What the route generator and the env plugin know about the app, for the devtools server. The
 * plugins are separate instances in one bundler process, so they share it through a global.
 */
interface CatalogRegistry {
  catalog: DevtoolsCatalog;
  listeners: Set<(catalog: DevtoolsCatalog) => void>;
}

const KEY = Symbol.for("nitro-router.devtools.catalog");

function registry(): CatalogRegistry {
  const scope = globalThis as { [KEY]?: CatalogRegistry };
  return (scope[KEY] ??= { catalog: {}, listeners: new Set() });
}

/** Replaces the parts of the catalog in `part`, and tells the devtools server. */
export function publishCatalog(part: DevtoolsCatalog) {
  const current = registry();
  current.catalog = { ...current.catalog, ...part };
  for (const listener of current.listeners) listener(current.catalog);
}

export const currentCatalog = () => registry().catalog;

export function subscribeCatalog(listener: (catalog: DevtoolsCatalog) => void) {
  const { listeners } = registry();
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
