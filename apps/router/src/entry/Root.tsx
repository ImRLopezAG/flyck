import { useState } from "react";
import { createRenderNavigator } from "../native/navigators";
import type { AnyNitroRouter } from "../router/createRouter";
import { NavigatorContext, RouterContext } from "../router/context";
import { Matches } from "../router/Matches";

/**
 * nitro-router's app root: creates the router once from the app's `getRouter`, and renders
 * `__root` around the native navigators. `__root` is a navigator, a stack by default, so its
 * `<Outlet />` is the app's root native container and a modal anywhere presents over everything.
 */
export function Root({ getRouter }: { getRouter: () => AnyNitroRouter }) {
  const [router] = useState(getRouter);
  const [renderNavigator] = useState(() => createRenderNavigator(router));
  return (
    <RouterContext.Provider value={router}>
      <NavigatorContext.Provider value={renderNavigator}>
        <Matches />
      </NavigatorContext.Provider>
    </RouterContext.Provider>
  );
}
