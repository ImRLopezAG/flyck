import type { AnyContext, AnyRoute, ResolveAllParamsFromParent, ResolveLoaderData } from "@tanstack/router-core";
import { defineExtension } from "flyck/kit";
import { connectSearchIndexing } from "./connect";

defineExtension({
  name: "@flyck/spotlight",
  routeOptions: ["index"],
  connect: (router, { main }) => (main ? connectSearchIndexing(router as never) : undefined),
});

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
     * Adds the page to the system search (Spotlight on iOS, AppSearch on Android) when it is
     * visited. `false` keeps this route and its children out. A function describes the page from its
     * params and loader data; returning `false` skips it. Without one, a page with a plain `title`
     * in its `screen` options is indexed under that title.
     */
    index?:
      | false
      | ((args: {
          params: ResolveAllParamsFromParent<TParentRoute, TParams>;
          loaderData: ResolveLoaderData<TLoaderFn> | undefined;
        }) => import("./entry").SearchableInfo | false | undefined);
  }
}
