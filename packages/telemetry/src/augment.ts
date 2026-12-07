import type { AnyRoute, AnyContext, ResolveAllParamsFromParent, ResolveLoaderData } from "@tanstack/router-core";
// telemetry — begin
declare module "@tanstack/router-core" {
  export interface RootRouteOptionsExtensions {
    telemetry?: import("./events").TelemetryOptions;
  }
  export interface FilebaseRouteOptionsInterface<
    TRegister,
    TParentRoute extends AnyRoute = AnyRoute,
    TId extends string = string,
    TPath extends string = string,
    TSearchValidator = undefined,
    TParams = {},
    TLoaderDeps extends Record<string, any> = {},
    TLoaderFn = undefined,
    TRouterContext = {},
    TRouteContextFn = AnyContext,
    TBeforeLoadFn = AnyContext,
    TRemountDepsFn = AnyContext,
    TSSR = unknown,
    TServerMiddlewares = unknown,
    THandlers = undefined,
  > {
    telemetry?: TId extends "__root__"
      ? import("./events").TelemetryOptions
      : {
          name?: string;
          track?: boolean;
          properties?: (args: {
            params: ResolveAllParamsFromParent<TParentRoute, TParams>;
            loaderData: ResolveLoaderData<TLoaderFn> | undefined;
          }) => import("./events").TelemetryProperties;
        };
  }
}
// telemetry — end
