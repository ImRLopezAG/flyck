import { startupMark } from "../router/instrumentation";
import { useEffect, useRef, useState } from "react";
import { createRenderNavigator } from "../native/navigators";
import type { AnyNitroRouter } from "../router/createRouter";
import { NavigatorContext, RouterContext, SlotOutletContext } from "../router/context";
import { SlotOutlet } from "../native/SlotOutlet";
import { attachSlots, type SlotDefinition } from "../slots/slotRouter";
import { SplashOverlay, type SplashConfig } from "../splash/SplashOverlay";
import { View } from "nitro-ui-renderer";
import { Matches } from "../router/Matches";
import { firstLoadSettled } from "../splash/firstLoad";
import { DevtoolsOverlay } from "../devtools/overlay";

const renderSlot = (name: string) => <SlotOutlet name={name} />;
const noop = () => {};

/**
 * nitro-router's app root: creates the router once from the app's `getRouter`, and renders
 * `__root` around the native navigators. `__root` is a navigator, a stack by default, so its
 * `<Outlet />` is the app's root native container and a modal anywhere presents over everything.
 */

export function Root({
  getRouter,
  slots = [],
  splash,
  onSplashReady = noop,
  reduceMotion,
}: {
  getRouter: () => AnyNitroRouter;
  /** The app's generated slots, which get a router each. */
  slots?: readonly SlotDefinition[];
  /** The cold-start splash from the plugin's `splash` option. */
  splash?: SplashConfig | undefined;
  /** Hides the native launch layer once the splash overlay's first frame has committed. */
  onSplashReady?: () => void;
  /** Whether the system's reduce-motion setting is on, for the splash intro. */
  reduceMotion?: boolean;
}) {
  const [router] = useState(() => {
    const created = getRouter();
    attachSlots(created, slots);
    return created;
  });
  const [loaded, setLoaded] = useState(false);
  const [splashHidden, setSplashHidden] = useState(splash === undefined);
  const marked = useRef(false);
  useEffect(() => {
    let active = true;
    void firstLoadSettled(router).then(() => {
      if (active) setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [router]);
  useEffect(() => {
    if (!loaded || !splashHidden || marked.current) return;
    marked.current = true;
    startupMark("firstDraw");
  }, [loaded, splashHidden]);
  const [renderNavigator] = useState(() => createRenderNavigator(router));
  return (
    <RouterContext.Provider value={router}>
      <NavigatorContext.Provider value={renderNavigator}>
        <SlotOutletContext.Provider value={renderSlot}>
          {splash === undefined && process.env.NODE_ENV === "production" ? (
            <Matches />
          ) : (
            <View layout={{ flex: 1 }}>
              <Matches />
              {process.env.NODE_ENV !== "production" && <DevtoolsOverlay router={router} />}
              {splash !== undefined && (
                <SplashOverlay
                  splash={splash}
                  router={router}
                  onFirstFrame={onSplashReady}
                  onHidden={() => setSplashHidden(true)}
                  reduceMotion={reduceMotion}
                />
              )}
            </View>
          )}
        </SlotOutletContext.Provider>
      </NavigatorContext.Provider>
    </RouterContext.Provider>
  );
}
