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
import { createRoute } from "./route";

/**
 * Creates the route of one file under the routes folder. The generator keeps the `path`
 * argument in step with the file's location.
 */
export function createFileRoute<
  TFilePath extends keyof FileRoutesByPath,
  TParentRoute extends AnyRoute = FileRoutesByPath[TFilePath]["parentRoute"],
  TId extends RouteConstraints["TId"] = FileRoutesByPath[TFilePath]["id"],
  TPath extends RouteConstraints["TPath"] = FileRoutesByPath[TFilePath]["path"],
  TFullPath extends RouteConstraints["TFullPath"] = FileRoutesByPath[TFilePath]["fullPath"],
>(_path?: TFilePath) {
  return <
    TRegister = Register,
    TSearchValidator = undefined,
    TParams = ResolveParams<TPath>,
    TRouteContextFn = AnyContext,
    TBeforeLoadFn = AnyContext,
    TLoaderDeps extends Record<string, any> = {},
    TLoaderFn = undefined,
    TChildren = unknown,
    TSSR = unknown,
    const TMiddlewares = unknown,
    THandlers = undefined,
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
      TRouteContextFn,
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
        TRouteContextFn,
        TBeforeLoadFn
      >,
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
    TRouteContextFn,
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
    return route as never;
  };
}
