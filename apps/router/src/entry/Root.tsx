import { useState } from "react";
import { createRenderNavigator } from "../native/navigators";
import type { AnyNitroRouter } from "../router/createRouter";
import { NavigatorContext, RouterContext, SlotOutletContext } from "../router/context";
import { SlotOutlet } from "../native/SlotOutlet";
import { attachSlots, type SlotDefinition } from "../slots/slotRouter";
import { Matches } from "../router/Matches";

/**
 * nitro-router's app root: creates the router once from the app's `getRouter`, and renders
 * `__root` around the native navigators. `__root` is a navigator, a stack by default, so its
 * `<Outlet />` is the app's root native container and a modal anywhere presents over everything.
 */
const renderSlot = (name: string) => <SlotOutlet name={name} />;

export function Root({
  getRouter,
  slots = [],
}: {
  getRouter: () => AnyNitroRouter;
  /** The app's generated slots, which get a router each. */
  slots?: readonly SlotDefinition[];
}) {
  const [router] = useState(() => {
    const created = getRouter();
    attachSlots(created, slots);
    return created;
  });
  const [renderNavigator] = useState(() => createRenderNavigator(router));
  return (
    <RouterContext.Provider value={router}>
      <NavigatorContext.Provider value={renderNavigator}>
        <SlotOutletContext.Provider value={renderSlot}>
          <Matches />
        </SlotOutletContext.Provider>
      </NavigatorContext.Provider>
    </RouterContext.Provider>
  );
}
