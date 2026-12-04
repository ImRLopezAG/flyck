import type { AnyRouteMatch } from "@tanstack/router-core";
import { useState, type ReactNode } from "react";
import { RootNavigator } from "../native/OutletStack";
import type { AnyNitroRouter } from "../router/createRouter";
import { NavigatorContext, RouterContext, type RenderNavigator } from "../router/context";
import { Matches } from "../router/Matches";

/**
 * `__root` is a navigator, a stack by default, so its `<Outlet />` is the app's root native
 * container and a modal anywhere can present over everything.
 */
const renderNavigator: RenderNavigator = (match: AnyRouteMatch, depth: number): ReactNode | undefined => {
  if (depth === 0 && match.routeId === "__root__") return <RootNavigator />;
  return undefined;
};

/**
 * nitro-router's app root: creates the router once from the app's `getRouter`, and renders
 * `__root` around the native navigators.
 */
export function Root({ getRouter }: { getRouter: () => AnyNitroRouter }) {
  const [router] = useState(getRouter);
  return (
    <RouterContext.Provider value={router}>
      <NavigatorContext.Provider value={renderNavigator}>
        <Matches />
      </NavigatorContext.Provider>
    </RouterContext.Provider>
  );
}
