/** A route as the Routes panel lists it, from the plugin's scan. */
export interface CatalogRoute {
  id: string;
  files: { shared?: string; ios?: string; android?: string };
  /** The route's `.lazy` files, whose screen code loads on first use. */
  lazyFiles?: { shared?: string; ios?: string; android?: string };
  navigator?: string;
  /** The slot the route belongs to, if any. */
  slot?: string;
}

/** A public env value and the file it came from, or `process` for the process environment. */
export interface CatalogEnv {
  name: string;
  value: string;
  source: string;
}

/** What the bundler knows about the app, which the server hands to every panel. */
export interface DevtoolsCatalog {
  routes?: CatalogRoute[];
  env?: CatalogEnv[];
}

/**
 * What the route generator and the env plugin know about the app, for the devtools server. The
 * plugins are separate instances in one bundler process, so they share it through a global.
 */
interface CatalogRegistry {
  catalog: DevtoolsCatalog;
  listeners: Set<(catalog: DevtoolsCatalog) => void>;
}

const KEY = Symbol.for("flyck.devtools.catalog");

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
