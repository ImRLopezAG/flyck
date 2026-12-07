import type { AnyContext, AnyRoute, ResolveAllParamsFromParent } from "@tanstack/router-core";
// notifications-routing — begin
declare module "@tanstack/router-core" {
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
    /**
     * How notifications meet this route. `foreground({ data, params })` decides how a notification
     * arriving while this route is on screen shows: `'banner'`, `'toast'` or `'none'`. `onAction` hears
     * action buttons and replies on notifications whose URL opens this route. The nearest route
     * that sets one wins, and `__root`'s is the default; without any, foreground notifications
     * show as banners.
     */
    notification?: import("./routing").NotificationRouteOptions<ResolveAllParamsFromParent<TParentRoute, TParams>>;
  }
}
// notifications-routing — end
