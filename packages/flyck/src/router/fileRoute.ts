import type {
  AnyContext,
  AnyRoute,
  FileBaseRouteOptions,
  FileRoutesByPath,
  Register,
  ResolveParams,
  Route as RouteType,
  RouteConstraints,
  UpdatableRouteOptions,
} from "@tanstack/router-core";
import type { AnyMiddleware, MiddlewareContext } from "../middleware/createMiddleware";
import { rememberRouteSource } from "./hot";
import { createRoute } from "./route";

// Defined by the app bundler: `false` in release builds, which drop what it guards.
declare const __DEV__: boolean;

/** The route context type a route's middleware adds, in the slot router-core reads it from. */
export type MiddlewareContextFn<TMiddleware> = () => MiddlewareContext<TMiddleware>;

/** A route file inside a `@name` slot folder, named by its path: `/@player/queue`. */
export type SlotFilePath = `/@${string}` | `${string}/@${string}`;

/** What the generated tree declares about a route file; slot routes live in their own untyped tree. */
type FileRouteInfo<TFilePath> = TFilePath extends keyof FileRoutesByPath
  ? FileRoutesByPath[TFilePath]
  : { parentRoute: AnyRoute; id: string; path: string; fullPath: string };

/**
 * Creates the route of one file under the routes folder. The generator keeps the `path`
 * argument in step with the file's location.
 */
export function createFileRoute<
  TFilePath extends keyof FileRoutesByPath | SlotFilePath,
  TParentRoute extends AnyRoute = FileRouteInfo<TFilePath>["parentRoute"],
  TId extends RouteConstraints["TId"] = FileRouteInfo<TFilePath>["id"],
  TPath extends RouteConstraints["TPath"] = FileRouteInfo<TFilePath>["path"],
  TFullPath extends RouteConstraints["TFullPath"] = FileRouteInfo<TFilePath>["fullPath"],
>(_path?: TFilePath) {
  return <
    TRegister = Register,
    TSearchValidator = undefined,
    TParams = ResolveParams<TPath>,
    TBeforeLoadFn = AnyContext,
    TLoaderDeps extends Record<string, any> = {},
    TLoaderFn = undefined,
    TChildren = unknown,
    TSSR = unknown,
    const TMiddlewares = unknown,
    THandlers = undefined,
    const TClientMiddleware extends readonly AnyMiddleware[] = [],
  >(
    options?: FileBaseRouteOptions<
      TRegister,
      TParentRoute,
      TId,
      TPath,
      TSearchValidator,
      TParams,
      TLoaderDeps,
      TLoaderFn,
      AnyContext,
      MiddlewareContextFn<TClientMiddleware>,
      TBeforeLoadFn,
      AnyContext,
      TSSR,
      TMiddlewares,
      THandlers
    > &
      UpdatableRouteOptions<
        TParentRoute,
        TId,
        TFullPath,
        TParams,
        TSearchValidator,
        TLoaderFn,
        TLoaderDeps,
        AnyContext,
        MiddlewareContextFn<TClientMiddleware>,
        TBeforeLoadFn
      > & { middleware?: TClientMiddleware },
  ): RouteType<
    TRegister,
    TParentRoute,
    TPath,
    TFullPath,
    TFilePath,
    TId,
    TSearchValidator,
    TParams,
    AnyContext,
    MiddlewareContextFn<TClientMiddleware>,
    TBeforeLoadFn,
    TLoaderDeps,
    TLoaderFn,
    TChildren,
    unknown,
    TSSR,
    TMiddlewares,
    THandlers
  > => {
    const route = createRoute(options as never);
    (route as { isRoot?: boolean }).isRoot = false;
    // The path argument is what a hot update compares to tell a moved route from an edited one.
    if (typeof __DEV__ !== "undefined" && __DEV__) rememberRouteSource(route as never, options, false, _path);
    return route as never;
  };
}
