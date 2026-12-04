import type { ParsedLocation } from "@tanstack/router-core";

type Expand<T> = T extends object ? { [K in keyof T]: T[K] } : T;
type UnionToIntersection<U> = (U extends unknown ? (value: U) => void : never) extends (value: infer I) => void
  ? I
  : never;

const NEXT = Symbol("nitro-router.middleware.next");

/** What `next()` resolves to; a handler returns it. */
export interface MiddlewareResult<TContext> {
  readonly [NEXT]: true;
  readonly context: TContext;
}

export interface MiddlewareOptions<TContext> {
  /** The context so far: the route's parent context plus what earlier middleware added. */
  context: TContext;
  location: ParsedLocation;
  params: Record<string, string>;
  /** Runs the rest of the chain with `context` added to it. */
  next: <TAdded extends object = {}>(options?: { context?: TAdded }) => Promise<MiddlewareResult<TContext & TAdded>>;
}

export interface Middleware<TContextOut = {}> {
  readonly "~types": { contextOut: TContextOut };
  /** Middleware that runs before this one. */
  readonly dependencies: readonly AnyMiddleware[];
  readonly run: (options: MiddlewareOptions<any>) => Promise<MiddlewareResult<any>> | MiddlewareResult<any>;
}

export type AnyMiddleware = Middleware<any>;

/** The context a list of middleware adds, merged in order. */
export type MiddlewareContext<TMiddlewares> = TMiddlewares extends readonly AnyMiddleware[]
  ? Expand<UnionToIntersection<TMiddlewares[number]["~types"]["contextOut"] | {}>>
  : {};

export interface MiddlewareBuilder<TContextIn> {
  /** Middleware that runs before this one; their context is typed in this handler. */
  middleware<const TDependencies extends readonly AnyMiddleware[]>(
    dependencies: TDependencies,
  ): MiddlewareBuilder<TContextIn & MiddlewareContext<TDependencies>> & { dependencies: TDependencies };
  handler<TResult extends MiddlewareResult<any>>(
    handler: (options: MiddlewareOptions<Expand<TContextIn>>) => Promise<TResult> | TResult,
  ): Middleware<TResult extends MiddlewareResult<infer TOut> ? Expand<TOut> : {}>;
}

function builder(dependencies: readonly AnyMiddleware[]): MiddlewareBuilder<any> {
  return {
    middleware: (more) => Object.assign(builder([...dependencies, ...more]), { dependencies: more }) as never,
    handler: (handler) => ({ "~types": undefined as never, dependencies, run: handler as never }),
  };
}

/**
 * Client middleware with TanStack Start's builder shape. Routes list it in `middleware`, and it
 * runs before the route's `beforeLoad`, on every navigation into the route, including back.
 *
 * ```ts
 * const auth = createMiddleware().handler(async ({ next }) => next({ context: { user: await getUser() } }));
 * ```
 */
export function createMiddleware(): MiddlewareBuilder<{}> {
  return builder([]);
}

/** Every middleware of a list with its dependencies before it, each once. */
function flatten(list: readonly AnyMiddleware[], seen = new Set<AnyMiddleware>(), out: AnyMiddleware[] = []) {
  for (const middleware of list) {
    if (seen.has(middleware)) continue;
    seen.add(middleware);
    flatten(middleware.dependencies, seen, out);
    out.push(middleware);
  }
  return out;
}

/**
 * Runs a route's middleware in order and returns the context they added. A thrown `redirect()`
 * or `notFound()` stops the chain.
 */
export async function runMiddleware(
  list: readonly AnyMiddleware[],
  options: { context: object; location: ParsedLocation; params: Record<string, string> },
): Promise<Record<string, unknown>> {
  const chain = flatten(list);
  const added: Record<string, unknown> = {};
  const step = async (index: number, context: object): Promise<MiddlewareResult<object>> => {
    if (index === chain.length) return { [NEXT]: true, context };
    let reached: MiddlewareResult<object> | undefined;
    const next = async (nextOptions?: { context?: object }) => {
      Object.assign(added, nextOptions?.context);
      reached = await step(index + 1, { ...context, ...nextOptions?.context });
      return reached as never;
    };
    const result = await chain[index]!.run({ context, location: options.location, params: options.params, next });
    if (result === undefined || (result as Partial<MiddlewareResult<object>>)[NEXT] !== true || reached === undefined) {
      throw new Error("A nitro-router middleware handler must return the result of next().");
    }
    return result;
  };
  await step(0, options.context);
  return added;
}
