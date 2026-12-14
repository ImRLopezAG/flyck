import type { AnyRoute, FileRoutesByPath, LazyRoute, LazyRouteOptions } from "@tanstack/router-core";

/**
 * Creates the deferred half of the route in a `.lazy.tsx` file: the screen's components, which
 * the generated tree loads the first time the route is navigated to, preloaded or warmed. Its
 * loader, `beforeLoad`, params, search, navigator and screen options stay in the route's own file,
 * because matching and native layout need them before the screen code runs.
 *
 * Nitro UI ships one script, so a `.lazy` file saves the time to evaluate its modules at start-up
 * (their top-level code and every import only they use), not download or parse time.
 */
export function createLazyFileRoute<TFilePath extends keyof FileRoutesByPath | (string & {})>(id: TFilePath) {
  return (options: LazyRouteOptions): LazyRoute<AnyRoute> => ({
    options: { ...options, id: id as string },
  });
}
