import { defineExtension } from "flyck/kit";
import { toast } from "flyck/kit";
import { databaseStartup } from "./startup";
import { createSync } from "./sync";

defineExtension({
  name: "@flyck/db",
  prepareOrder: 20,
  rootOptions: ["sync"],
  prepareRoute(options, root) {
    if (!root) return options;
    const own = options?.beforeLoad;
    return {
      ...options,
      beforeLoad: (args: any) => {
        const startup = databaseStartup();
        const load = () => own?.(args);
        return startup ? startup.then(load) : load();
      },
    };
  },
  connect(router, { slot }) {
    const policy = router.routeTree.options.sync;
    if (slot !== undefined || !policy) return;
    const connection = createSync(policy, {
      windowId: router.windowId,
      onPushError: () => {
        toast.error({ title: "Could not sync changes" });
      },
    });
    return () => connection.dispose();
  },
});

import type { AnyRoute, AnyContext } from "@tanstack/router-core";
// optional-sync — begin
declare module "@tanstack/router-core" {
  export interface RootRouteOptionsExtensions {
    sync?: import("./sync").SyncPolicy;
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
    sync?: TId extends "__root__" ? import("./sync").SyncPolicy : never;
  }
}
// optional-sync — end
