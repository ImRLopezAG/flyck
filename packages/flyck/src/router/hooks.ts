import type {
  AnyRouteMatch,
  AnyRouter,
  MakeRouteMatch,
  MakeRouteMatchUnion,
  RegisteredRouter,
  ResolveUseLoaderData,
  ResolveUseLoaderDeps,
  ResolveUseParams,
  ResolveUseSearch,
  RouterState,
  StrictOrFrom,
  ThrowConstraint,
  ThrowOrOptional,
  UseLoaderDataResult,
  UseLoaderDepsResult,
  UseNavigateResult,
  UseParamsResult,
  UseRouteContextResult,
  UseSearchResult,
} from "@tanstack/router-core";
import { useContext, useSyncExternalStore } from "react";
import type { AnyFlyck } from "./createRouter";
import { RouterContext, useMatchScope } from "./context";
import type { SlotNavigate } from "./augment";
import { shallowEqual, useSelector, type SubscribableStore } from "./useSelector";

export function useRouter<TRouter extends AnyRouter = RegisteredRouter>(): TRouter {
  const router = useContext(RouterContext);
  if (router === null) throw new Error("useRouter must be used inside flyck's app root.");
  return router as TRouter;
}

function stateStore(router: AnyRouter) {
  return router.stores.__store as unknown as SubscribableStore<RouterState<AnyRouter["routeTree"]>>;
}

/** A store that never changes, for hooks that have nothing live to read. */
const idleStore: SubscribableStore<undefined> = { get: () => undefined, subscribe: () => ({ unsubscribe() {} }) };

/**
 * The router's current matches, or undefined when `scoped`: a screen renders the matches its
 * history entry committed, so it doesn't subscribe to the router's, and isn't told of their changes.
 */
export function useLiveMatches(router: AnyRouter, scoped: boolean): readonly AnyRouteMatch[] | undefined {
  const store = (scoped ? idleStore : stateStore(router)) as SubscribableStore<
    RouterState<AnyRouter["routeTree"]> | undefined
  >;
  return useSelector(store, (state) => state?.matches, shallowEqual);
}

export function useRouterState<TRouter extends AnyRouter = RegisteredRouter, TSelected = unknown>(options?: {
  router?: TRouter;
  select?: (state: RouterState<TRouter["routeTree"]>) => TSelected;
}): unknown extends TSelected ? RouterState<TRouter["routeTree"]> : TSelected {
  const contextRouter = useContext(RouterContext);
  const router = options?.router ?? contextRouter;
  if (router === null || router === undefined) {
    throw new Error("useRouterState must be used inside flyck's app root.");
  }
  const select = options?.select ?? ((state: unknown) => state);
  return useSelector(stateStore(router), select as never, shallowEqual) as never;
}

/**
 * Finds the match a hook reads: the one for `from`, or the nearest match of the subtree. Inside
 * a screen this reads the matches its history entry committed, elsewhere the router's current ones.
 */
function useMatchValue(options: { from?: string; strict?: boolean; shouldThrow?: boolean }): AnyRouteMatch | undefined {
  const scope = useMatchScope();
  const router = useRouter();
  // A screen reads its own committed matches, so it does not re-render on every navigation.
  const live = useLiveMatches(router, scope.matches !== undefined);
  const matches = scope.matches ?? live!;
  const match =
    options.from !== undefined
      ? matches.find((candidate) => candidate.routeId === options.from)
      : scope.routeId !== undefined
        ? matches.find((candidate) => candidate.routeId === scope.routeId)
        : matches.at(-1);
  if (match === undefined && options.shouldThrow !== false) {
    throw new Error(
      options.from === undefined
        ? "No route match is rendering here."
        : `Could not find an active match from "${options.from}".`,
    );
  }
  return match;
}

export type UseMatchOptions<
  TRouter extends AnyRouter,
  TFrom,
  TStrict extends boolean,
  TThrow extends boolean,
  TSelected,
> = StrictOrFrom<TRouter, TFrom, TStrict> & {
  select?: (match: MakeRouteMatch<TRouter["routeTree"], TFrom, TStrict>) => TSelected;
  shouldThrow?: TThrow;
};

export type UseMatchResult<
  TRouter extends AnyRouter,
  TFrom,
  TStrict extends boolean,
  TSelected,
> = unknown extends TSelected
  ? TStrict extends true
    ? MakeRouteMatch<TRouter["routeTree"], TFrom, TStrict>
    : MakeRouteMatchUnion<TRouter>
  : TSelected;

export function useMatch<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TThrow extends boolean = true,
  TSelected = unknown,
>(
  options: UseMatchOptions<TRouter, TFrom, TStrict, ThrowConstraint<TStrict, TThrow>, TSelected>,
): ThrowOrOptional<UseMatchResult<TRouter, TFrom, TStrict, TSelected>, TThrow> {
  return useMatchField(options, (match) => match) as never;
}

function useMatchField<T>(options: unknown, read: (match: AnyRouteMatch) => T) {
  const match = useMatchValue((options ?? {}) as never);
  if (match === undefined) return undefined;
  const value = read(match);
  const select = (options as { select?: (value: T) => unknown } | undefined)?.select;
  return select ? select(value) : value;
}

type FieldOptions<
  TRouter extends AnyRouter,
  TFrom,
  TStrict extends boolean,
  TThrow extends boolean,
  TValue,
  TSelected,
> = StrictOrFrom<TRouter, TFrom, TStrict> & { select?: (value: TValue) => TSelected; shouldThrow?: TThrow };

export function useParams<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TThrow extends boolean = true,
  TSelected = unknown,
>(
  options: FieldOptions<
    TRouter,
    TFrom,
    TStrict,
    ThrowConstraint<TStrict, TThrow>,
    ResolveUseParams<TRouter, TFrom, TStrict>,
    TSelected
  >,
): ThrowOrOptional<UseParamsResult<TRouter, TFrom, TStrict, TSelected>, TThrow> {
  return useMatchField(options, (match) => (options.strict === false ? match.params : match._strictParams)) as never;
}

export function useSearch<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TThrow extends boolean = true,
  TSelected = unknown,
>(
  options: FieldOptions<
    TRouter,
    TFrom,
    TStrict,
    ThrowConstraint<TStrict, TThrow>,
    ResolveUseSearch<TRouter, TFrom, TStrict>,
    TSelected
  >,
): ThrowOrOptional<UseSearchResult<TRouter, TFrom, TStrict, TSelected>, TThrow> {
  return useMatchField(options, (match) => match.search) as never;
}

export function useLoaderData<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TSelected = unknown,
>(
  options: StrictOrFrom<TRouter, TFrom, TStrict> & {
    select?: (data: ResolveUseLoaderData<TRouter, TFrom, TStrict>) => TSelected;
  },
): UseLoaderDataResult<TRouter, TFrom, TStrict, TSelected> {
  return useMatchField(options, (match) => match.loaderData) as never;
}

export function useLoaderDeps<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TSelected = unknown,
>(
  options: StrictOrFrom<TRouter, TFrom> & { select?: (deps: ResolveUseLoaderDeps<TRouter, TFrom>) => TSelected },
): UseLoaderDepsResult<TRouter, TFrom, TSelected> {
  return useMatchField(options, (match) => match.loaderDeps) as never;
}

export function useRouteContext<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TSelected = unknown,
>(
  options: StrictOrFrom<TRouter, TFrom, TStrict> & { select?: (context: never) => TSelected },
): UseRouteContextResult<TRouter, TFrom, TStrict, TSelected> {
  return useMatchField(options, (match) => match.context) as never;
}

/**
 * Navigates the app, or with `slot`, only that named slot, typed against the slot's routes.
 */
export function useNavigate<
  TRouter extends AnyRouter = RegisteredRouter,
  TDefaultFrom extends string = string,
>(defaults?: { from?: TDefaultFrom }): UseNavigateResult<TDefaultFrom> & SlotNavigate {
  const router = useRouter<TRouter>();
  return ((options: Record<string, unknown>) =>
    router.navigate(
      ("slot" in options ? options : { from: defaults?.from, ...options }) as never,
    )) as UseNavigateResult<TDefaultFrom> & SlotNavigate;
}

/** Whether the router has a screen to go back to in the focused stack. */
export function useCanGoBack(): boolean {
  // Hydration can add a parent beneath a committed deep link without changing its location.
  const router = useRouter<AnyFlyck>();
  return useSyncExternalStore(router.outlets.subscribe, router.history.canGoBack, router.history.canGoBack);
}

// Route-bound variants, read from `Route.useParams()` and friends.

export type UseMatchRoute<TFrom> = <TRouter extends AnyRouter = RegisteredRouter, TSelected = unknown>(options?: {
  select?: (match: MakeRouteMatch<TRouter["routeTree"], TFrom>) => TSelected;
}) => UseMatchResult<TRouter, TFrom, true, TSelected>;

export type UseParamsRoute<TFrom> = <TRouter extends AnyRouter = RegisteredRouter, TSelected = unknown>(options?: {
  select?: (params: ResolveUseParams<TRouter, TFrom, true>) => TSelected;
}) => UseParamsResult<TRouter, TFrom, true, TSelected>;

export type UseSearchRoute<TFrom> = <TRouter extends AnyRouter = RegisteredRouter, TSelected = unknown>(options?: {
  select?: (search: ResolveUseSearch<TRouter, TFrom, true>) => TSelected;
}) => UseSearchResult<TRouter, TFrom, true, TSelected>;

export type UseLoaderDataRoute<TFrom> = <TRouter extends AnyRouter = RegisteredRouter, TSelected = unknown>(options?: {
  select?: (data: ResolveUseLoaderData<TRouter, TFrom, true>) => TSelected;
}) => UseLoaderDataResult<TRouter, TFrom, true, TSelected>;

export type UseLoaderDepsRoute<TFrom> = <TRouter extends AnyRouter = RegisteredRouter, TSelected = unknown>(options?: {
  select?: (deps: ResolveUseLoaderDeps<TRouter, TFrom>) => TSelected;
}) => UseLoaderDepsResult<TRouter, TFrom, TSelected>;

export type UseRouteContextRoute<TFrom> = <
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
>(options?: {
  select?: (context: never) => TSelected;
}) => UseRouteContextResult<TRouter, TFrom, true, TSelected>;
