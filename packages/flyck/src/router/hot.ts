import type { AnyRoute, AnyRouter } from "@tanstack/router-core";

/*
 * The route hot update runtime. Only the dev server's bundles use it: route files import it from
 * the footer flyck/plugin adds in development, and the route constructors and createRouter call
 * it behind `__DEV__`, which release builds define as `false`, so they drop it.
 */

/**
 * Options whose new value only changes what a screen renders. React Refresh re-renders the
 * mounted screens and keeps their state; the pending timings apply from the next load.
 */
const RENDER_KEYS: ReadonlySet<string> = new Set([
  "component",
  "pendingComponent",
  "errorComponent",
  "notFoundComponent",
  "offlineComponent",
  "permissionComponent",
  "pendingMs",
  "pendingMinMs",
]);

/** Options whose new value changes the data a screen shows; the route's matches load again. */
const DATA_KEYS: ReadonlySet<string> = new Set([
  "loader",
  "beforeLoad",
  "loaderDeps",
  "context",
  "staleTime",
  "preloadStaleTime",
  "gcTime",
  "preloadGcTime",
  "shouldReload",
]);

/** Options the generated route tree sets through `Route.update`; an edit to a route file never changes them. */
const TREE_KEYS = ["id", "path", "getParentRoute"] as const;

/** What a route file passed to `createFileRoute` or `createRootRoute`, before any extension prepared it. */
interface RouteSource {
  root: boolean;
  /** The `createFileRoute` argument, which the generator keeps in step with the file's location. */
  path?: string;
  options: Record<string, unknown>;
}

export type RouteUpdate =
  | { kind: "compatible"; changed: string[]; reload: boolean }
  | { kind: "incompatible"; reason: string };

/** The registry survives a hot update of this module; a full reload starts a new runtime and clears it. */
interface HotRegistry {
  sources: WeakMap<AnyRoute, RouteSource>;
  /** Route module id → the route object in the live route tree, the one its first run created. */
  modules: Map<string, AnyRoute>;
  routers: Set<AnyRouter>;
}

const REGISTRY = Symbol.for("flyck.hot");

function registry(): HotRegistry {
  const global = globalThis as { [REGISTRY]?: HotRegistry };
  global[REGISTRY] ??= { sources: new WeakMap(), modules: new Map(), routers: new Set() };
  return global[REGISTRY];
}

/** Route constructors record what the route file wrote, so a hot update can compare it with the edit. */
export function rememberRouteSource(route: AnyRoute, options: unknown, root: boolean, path?: string) {
  const source: RouteSource = { root, options: { ...(options as Record<string, unknown> | undefined) } };
  if (path !== undefined) source.path = path;
  registry().sources.set(route, source);
}

/** Routers whose matches load again after a data option of a mounted route changes. */
export function registerHotRouter(router: AnyRouter) {
  const { routers } = registry();
  routers.add(router);
  return () => routers.delete(router);
}

/** Removes every route module, recorded route and router; for tests. */
export function resetHotRegistry() {
  delete (globalThis as { [REGISTRY]?: HotRegistry })[REGISTRY];
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

/**
 * Whether two option values are the same source: equal primitives, identical references,
 * and arrays and plain objects of such values. Closures can capture different values even
 * when they have identical source text. Any other object is the same only when it
 * is the same object, since an edit may have changed what it holds; a value this can't tell
 * apart counts as changed.
 */
export function sameSource(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  if (depth > 16) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => sameSource(item, b[index], depth + 1));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    return keys.every((key) => Object.hasOwn(b, key) && sameSource(a[key], b[key], depth + 1));
  }
  return false;
}

/**
 * Whether a route file's edit can apply to the running app. Render options may change freely and
 * data options make the route load again; every other option shapes the route tree, its native
 * navigator or its URL, so a change to it needs a full reload.
 */
export function compareRouteSources(previous: RouteSource, next: RouteSource): RouteUpdate {
  if (previous.root !== next.root)
    return { kind: "incompatible", reason: "it switched between a root route and a file route" };
  if (previous.path !== next.path)
    return { kind: "incompatible", reason: `its path changed to ${JSON.stringify(next.path)}` };
  const changed: string[] = [];
  let reload = false;
  const keys = new Set([...Object.keys(previous.options), ...Object.keys(next.options)]);
  for (const key of keys) {
    if (sameSource(previous.options[key], next.options[key])) continue;
    if (DATA_KEYS.has(key)) reload = true;
    else if (!RENDER_KEYS.has(key)) return { kind: "incompatible", reason: `its "${key}" option changed` };
    changed.push(key);
  }
  return { kind: "compatible", changed, reload };
}

/** Thrown from a route module's hot handler; Nitro UI's dev client then reloads the whole app. */
export class RouteReloadRequired extends Error {
  constructor(moduleId: string, reason: string) {
    super(`flyck: ${moduleId} needs a full reload because ${reason}.`);
    this.name = "RouteReloadRequired";
  }
}

/** Records a route module's route the first time it runs, the object the route tree holds. */
export function trackRouteModule(moduleId: string, route: AnyRoute) {
  const { modules } = registry();
  if (!modules.has(moduleId)) modules.set(moduleId, route);
}

type RefreshRuntime = { getFamilyByType?: (type: unknown) => unknown };

/** Whether React Refresh knows the component, so it re-renders its mounted instances in place. */
function refreshes(previous: unknown, component: unknown) {
  const refresh = (globalThis as { __reactRefresh?: RefreshRuntime }).__reactRefresh;
  const family = refresh?.getFamilyByType?.(component);
  return family !== undefined && family === refresh?.getFamilyByType?.(previous);
}

/**
 * Applies a route module's new exports to the route the tree holds, keeping every router's
 * history, so the app stays on the same screens. The new options replace the old ones apart
 * from the ones the generated tree set. A data option change loads the route's matches again;
 * a new component that React Refresh doesn't know renders through that load as well.
 *
 * Anything it can't apply throws `RouteReloadRequired`: an edit that changes the route's
 * structure, a module that exports more than `Route`, or a route it never recorded.
 */
export function acceptRouteUpdate(moduleId: string, exports: Record<string, unknown>): RouteUpdate {
  const names = Object.keys(exports).filter((name) => name !== "__esModule");
  if (names.length !== 1 || names[0] !== "Route") {
    throw new RouteReloadRequired(moduleId, "a route file that exports more than `Route` can't update in place");
  }
  const { sources, modules, routers } = registry();
  const live = modules.get(moduleId);
  const next = exports.Route as AnyRoute | undefined;
  const previousSource = live === undefined ? undefined : sources.get(live);
  const nextSource = next === undefined ? undefined : sources.get(next);
  if (live === undefined || previousSource === undefined || next === undefined || nextSource === undefined) {
    throw new RouteReloadRequired(moduleId, "its route was not created by flyck in this session");
  }
  const update = compareRouteSources(previousSource, nextSource);
  if (update.kind === "incompatible") throw new RouteReloadRequired(moduleId, update.reason);
  if (live === next) return update;
  const options = live.options as unknown as Record<string, unknown>;
  const kept = Object.fromEntries(TREE_KEYS.filter((key) => key in options).map((key) => [key, options[key]]));
  // Hooks in the edited module close over its new Route, which the generated tree never initializes.
  next.update(kept as never);
  next.init(0);
  if (next.id !== live.id || next.fullPath !== live.fullPath)
    throw new RouteReloadRequired(moduleId, "its generated route identity changed");
  live.options = next.options;
  sources.set(live, nextSource);
  const render = update.changed.some(
    (key) =>
      (key === "component" || key.endsWith("Component")) &&
      !refreshes(previousSource.options[key], nextSource.options[key]),
  );
  if (update.reload || render) {
    for (const router of routers) {
      const mounted = (router.routesById as Record<string, AnyRoute>)[live.id] === live;
      if (mounted) void router.invalidate({ filter: (match) => match.routeId === live.id }).catch(console.error);
    }
  }
  return update;
}
