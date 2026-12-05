import {
  BaseRootRoute,
  BaseRoute,
  type AnyContext,
  type AnyRoute,
  type UseNavigateResult,
  type Register,
  type ResolveFullPath,
  type ResolveId,
  type ResolveParams,
  type RootRouteOptions,
  type RouteConstraints,
  type RouteOptions,
} from "@tanstack/router-core";
import { createElement } from "react";
import {
  useLoaderData,
  useLoaderDeps,
  useMatch,
  useNavigate,
  useParams,
  useRouteContext,
  useSearch,
  type UseLoaderDataRoute,
  type UseLoaderDepsRoute,
  type UseMatchRoute,
  type UseParamsRoute,
  type UseRouteContextRoute,
  type UseSearchRoute,
} from "./hooks";
import { Link, type RouteLink } from "./Link";
import { useScreenOptions } from "../native/screenOptions";
import { useSlots } from "../slots/useSlots";
import type { NavigatorAboveId, NavigatorScreenOptions, SlotElements } from "./augment";
import { withMiddleware } from "../middleware/compose";
import "./augment";
// flags — begin
import { installFlags } from "../flags/registry";
import type { FlagsOptions } from "../flags/types";
// flags — end
// db — begin
import { databaseStartup } from "../db/startup";
// auth — begin
import type { AnyAuth } from "../auth/createAuth";
// auth — end
// biometric — begin
import { lockGate } from "../auth/lock/connect";
// biometric — end
// db — end

/** Hooks and `Link` bound to one route, shared by `Route` and `RootRoute`. */
function bindRouteApi(route: { id: string; fullPath: string }) {
  const from = () => ({ from: route.id }) as never;
  return {
    useMatch: ((options) => useMatch(Object.assign({}, options, from()))) as UseMatchRoute<string>,
    useRouteContext: ((options) => useRouteContext(Object.assign({}, options, from()))) as UseRouteContextRoute<string>,
    useSearch: ((options) => useSearch(Object.assign({}, options, from()))) as UseSearchRoute<string>,
    useParams: ((options) => useParams(Object.assign({}, options, from()))) as UseParamsRoute<string>,
    useLoaderDeps: ((options) => useLoaderDeps(Object.assign({}, options, from()))) as UseLoaderDepsRoute<string>,
    useLoaderData: ((options) => useLoaderData(Object.assign({}, options, from()))) as UseLoaderDataRoute<string>,
    useNavigate: () => useNavigate({ from: route.fullPath }),
    Link: (props: object) => createElement(Link as never, { from: route.fullPath, ...props }),
    useScreenOptions: (options: object) => useScreenOptions(options as never),
    useSlots: () => useSlots(route.id),
  };
}

export class Route<
  in out TRegister = unknown,
  in out TParentRoute extends RouteConstraints["TParentRoute"] = AnyRoute,
  in out TPath extends RouteConstraints["TPath"] = "/",
  in out TFullPath extends RouteConstraints["TFullPath"] = ResolveFullPath<TParentRoute, TPath>,
  in out TCustomId extends RouteConstraints["TCustomId"] = string,
  in out TId extends RouteConstraints["TId"] = ResolveId<TParentRoute, TCustomId, TPath>,
  in out TSearchValidator = undefined,
  in out TParams = ResolveParams<TPath>,
  in out TRouterContext = AnyContext,
  in out TRouteContextFn = AnyContext,
  in out TBeforeLoadFn = AnyContext,
  in out TLoaderDeps extends Record<string, any> = {},
  in out TLoaderFn = undefined,
  in out TChildren = unknown,
  in out TFileRouteTypes = unknown,
  in out TSSR = unknown,
  in out TServerMiddlewares = unknown,
  in out THandlers = undefined,
> extends BaseRoute<
  TRegister,
  TParentRoute,
  TPath,
  TFullPath,
  TCustomId,
  TId,
  TSearchValidator,
  TParams,
  TRouterContext,
  TRouteContextFn,
  TBeforeLoadFn,
  TLoaderDeps,
  TLoaderFn,
  TChildren,
  TFileRouteTypes,
  TSSR,
  TServerMiddlewares,
  THandlers
> {
  declare useMatch: UseMatchRoute<TId>;
  declare useRouteContext: UseRouteContextRoute<TId>;
  declare useSearch: UseSearchRoute<TId>;
  declare useParams: UseParamsRoute<TId>;
  declare useLoaderDeps: UseLoaderDepsRoute<TId>;
  declare useLoaderData: UseLoaderDataRoute<TId>;
  declare useNavigate: () => UseNavigateResult<TFullPath>;
  declare Link: RouteLink<TFullPath>;
  declare useScreenOptions: (options: NavigatorScreenOptions[NavigatorAboveId<TId & string>]) => void;
  declare useSlots: () => SlotElements<TId>;

  constructor(
    options?: RouteOptions<
      TRegister,
      TParentRoute,
      TId,
      TCustomId,
      TFullPath,
      TPath,
      TSearchValidator,
      TParams,
      TLoaderDeps,
      TLoaderFn,
      TRouterContext,
      TRouteContextFn,
      TBeforeLoadFn,
      TSSR,
      TServerMiddlewares,
      THandlers
    >,
  ) {
    super(withMiddleware(options));
    Object.assign(this, bindRouteApi(this as never));
  }
}

export function createRoute<
  TRegister = unknown,
  TParentRoute extends RouteConstraints["TParentRoute"] = AnyRoute,
  TPath extends RouteConstraints["TPath"] = "/",
  TFullPath extends RouteConstraints["TFullPath"] = ResolveFullPath<TParentRoute, TPath>,
  TCustomId extends RouteConstraints["TCustomId"] = string,
  TId extends RouteConstraints["TId"] = ResolveId<TParentRoute, TCustomId, TPath>,
  TSearchValidator = undefined,
  TParams = ResolveParams<TPath>,
  TRouteContextFn = AnyContext,
  TBeforeLoadFn = AnyContext,
  TLoaderDeps extends Record<string, any> = {},
  TLoaderFn = undefined,
  TChildren = unknown,
  TSSR = unknown,
  const TServerMiddlewares = unknown,
>(
  options: RouteOptions<
    TRegister,
    TParentRoute,
    TId,
    TCustomId,
    TFullPath,
    TPath,
    TSearchValidator,
    TParams,
    TLoaderDeps,
    TLoaderFn,
    AnyContext,
    TRouteContextFn,
    TBeforeLoadFn,
    TSSR,
    TServerMiddlewares
  >,
) {
  return new Route<
    TRegister,
    TParentRoute,
    TPath,
    TFullPath,
    TCustomId,
    TId,
    TSearchValidator,
    TParams,
    AnyContext,
    TRouteContextFn,
    TBeforeLoadFn,
    TLoaderDeps,
    TLoaderFn,
    TChildren,
    unknown,
    TSSR,
    TServerMiddlewares
  >(options);
}

export class RootRoute<
  in out TRegister = unknown,
  in out TSearchValidator = undefined,
  in out TRouterContext = {},
  in out TRouteContextFn = AnyContext,
  in out TBeforeLoadFn = AnyContext,
  in out TLoaderDeps extends Record<string, any> = {},
  in out TLoaderFn = undefined,
  in out TChildren = unknown,
  in out TFileRouteTypes = unknown,
  in out TSSR = unknown,
  in out TServerMiddlewares = unknown,
  in out THandlers = undefined,
> extends BaseRootRoute<
  TRegister,
  TSearchValidator,
  TRouterContext,
  TRouteContextFn,
  TBeforeLoadFn,
  TLoaderDeps,
  TLoaderFn,
  TChildren,
  TFileRouteTypes,
  TSSR,
  TServerMiddlewares,
  THandlers
> {
  declare useMatch: UseMatchRoute<"__root__">;
  declare useRouteContext: UseRouteContextRoute<"__root__">;
  declare useSearch: UseSearchRoute<"__root__">;
  declare useParams: UseParamsRoute<"__root__">;
  declare useLoaderDeps: UseLoaderDepsRoute<"__root__">;
  declare useLoaderData: UseLoaderDataRoute<"__root__">;
  declare useNavigate: () => UseNavigateResult<"/">;
  declare Link: RouteLink<"/">;
  declare useScreenOptions: (options: NavigatorScreenOptions["stack"]) => void;
  declare useSlots: () => SlotElements<"__root__">;

  constructor(
    options?: RootRouteOptions<
      TRegister,
      TSearchValidator,
      TRouterContext,
      TRouteContextFn,
      TBeforeLoadFn,
      TLoaderDeps,
      TLoaderFn,
      TSSR,
      TServerMiddlewares,
      THandlers
    >,
  ) {
    // flags — begin
    // Reads the cached flag values now, before any router exists, so the first load already sees them.
    const flags = (options as { flags?: FlagsOptions } | undefined)?.flags;
    if (flags !== undefined) installFlags(flags);
    // flags — end
    // db — begin
    const beforeLoad = options?.beforeLoad;
    super(
      withMiddleware({
        ...options,
        beforeLoad: (context: never) => {
          const startup = databaseStartup();
          // auth — begin
          // `auth` reaches every route as `context.auth`, once the stored session was read.
          const auth = (options as { auth?: AnyAuth } | undefined)?.auth;
          if (auth !== undefined) {
            const own = beforeLoad as ((context: never) => unknown) | undefined;
            const withAuth = async () => {
              await auth.ready;
              // biometric — begin
              await lockGate(auth, (context as unknown as { location: never }).location);
              // biometric — end
              const added = { auth: auth.context() };
              const args = context as unknown as { context: object };
              const result = await own?.({ ...args, context: { ...args.context, ...added } } as never);
              return { ...added, ...(result as object | undefined) };
            };
            return startup ? startup.then(withAuth) : withAuth();
          }
          // auth — end
          const load = () => (beforeLoad as ((context: never) => unknown) | undefined)?.(context);
          return startup ? startup.then(load) : load();
        },
      }) as never,
    );
    // db — end
    Object.assign(this, bindRouteApi(this as never));
  }
}

// followups — begin
/** Type-only: the `auth` a root route was created with, so the generated tree can register it. */
export interface RootAuthCarrier<TAuth> {
  readonly "~auth"?: TAuth;
}

/**
 * The `auth` option of a root route, or `undefined` without one. The generated route tree
 * registers it as `Register["auth"]`, so apps never declare it themselves (R50).
 */
export type RootAuth<TRoute> =
  TRoute extends RootAuthCarrier<infer TAuth>
    ? unknown extends TAuth
      ? undefined
      : Exclude<TAuth, undefined> extends never
        ? undefined
        : Exclude<TAuth, undefined>
    : undefined;
// followups — end

export function createRootRoute<
  TRegister = Register,
  TSearchValidator = undefined,
  TRouterContext = {},
  TRouteContextFn = AnyContext,
  TBeforeLoadFn = AnyContext,
  TLoaderDeps extends Record<string, any> = {},
  TLoaderFn = undefined,
  TSSR = unknown,
  const TServerMiddlewares = unknown,
  THandlers = undefined,
  const TAuth extends AnyAuth | undefined = undefined, // followups
  // notifications-routing — begin
  TToast extends import("../ui/toast/resolve").ToastRootOption = import("../ui/toast/resolve").ToastRootOption,
  // notifications-routing — end
>(
  options?: RootRouteOptions<
    TRegister,
    TSearchValidator,
    TRouterContext,
    TRouteContextFn,
    TBeforeLoadFn,
    TLoaderDeps,
    TLoaderFn,
    TSSR,
    TServerMiddlewares,
    THandlers
  > & { auth?: TAuth } & // followups
    // notifications-routing — begin
    { toast?: TToast },
  // notifications-routing — end
): RootRoute<
  TRegister,
  TSearchValidator,
  TRouterContext,
  TRouteContextFn,
  TBeforeLoadFn,
  TLoaderDeps,
  TLoaderFn,
  unknown,
  unknown,
  TSSR,
  TServerMiddlewares,
  THandlers
> &
  RootAuthCarrier<TAuth> &
  // notifications-routing — begin
  // Type only: the generated route tree registers `toast.variant`'s names and props from it.
  { readonly "~toast"?: TToast } {
  // notifications-routing — end
  return new RootRoute<
    TRegister,
    TSearchValidator,
    TRouterContext,
    TRouteContextFn,
    TBeforeLoadFn,
    TLoaderDeps,
    TLoaderFn,
    unknown,
    unknown,
    TSSR,
    TServerMiddlewares,
    THandlers
  >(options) as never;
}

/** A root route whose router `context` must satisfy `TRouterContext`. */
export function createRootRouteWithContext<TRouterContext extends {}>() {
  return <
    TRegister = Register,
    TRouteContextFn = AnyContext,
    TBeforeLoadFn = AnyContext,
    TSearchValidator = undefined,
    TLoaderDeps extends Record<string, any> = {},
    TLoaderFn = undefined,
    TSSR = unknown,
    TServerMiddlewares = unknown,
    const TAuth extends AnyAuth | undefined = undefined, // followups
    // notifications-routing — begin
    TToast extends import("../ui/toast/resolve").ToastRootOption = import("../ui/toast/resolve").ToastRootOption,
    // notifications-routing — end
  >(
    options?: RootRouteOptions<
      TRegister,
      TSearchValidator,
      TRouterContext,
      TRouteContextFn,
      TBeforeLoadFn,
      TLoaderDeps,
      TLoaderFn,
      TSSR,
      TServerMiddlewares
    > & { auth?: TAuth } & { toast?: TToast },
  ) =>
    createRootRoute<
      TRegister,
      TSearchValidator,
      TRouterContext,
      TRouteContextFn,
      TBeforeLoadFn,
      TLoaderDeps,
      TLoaderFn,
      TSSR,
      TServerMiddlewares,
      undefined,
      TAuth,
      TToast
    >(options);
}
