import { runMiddleware, type AnyMiddleware } from "./createMiddleware";

type BeforeLoad = (context: { context: object; location: never; params: Record<string, string> }) => unknown;

/**
 * Compiles a route's `middleware` into its `beforeLoad`: the middleware run first, in order,
 * then the route's own `beforeLoad` sees their context. Router-core runs each matched route's
 * `beforeLoad` once per navigation, parent to child, so `__root`'s middleware runs first.
 */
export function withMiddleware<T>(options: T): T {
  const { middleware, beforeLoad } = (options ?? {}) as {
    middleware?: readonly AnyMiddleware[];
    beforeLoad?: BeforeLoad;
  };
  if (middleware === undefined || middleware.length === 0) return options;
  const compiled = async (args: Parameters<BeforeLoad>[0]) => {
    const added = await runMiddleware(middleware, args as never);
    const own = await beforeLoad?.({ ...args, context: { ...args.context, ...added } });
    return { ...added, ...(own as object | undefined) };
  };
  return { ...options, beforeLoad: Object.assign(compiled, { [OWN_BEFORE_LOAD]: beforeLoad ?? null }) } as T;
}

const OWN_BEFORE_LOAD = Symbol("nitro-router.ownBeforeLoad");

/** A route's options as the app wrote them, with its own `beforeLoad` rather than the compiled one. */
export function ownOptions(options: object): Record<string, unknown> {
  const { beforeLoad, ...rest } = options as { beforeLoad?: Record<symbol, unknown> };
  if (beforeLoad === undefined || !(OWN_BEFORE_LOAD in beforeLoad)) return { ...rest, beforeLoad };
  return { ...rest, beforeLoad: beforeLoad[OWN_BEFORE_LOAD] ?? undefined };
}
