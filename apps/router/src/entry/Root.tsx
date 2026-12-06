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
import { DEFAULT_STATIC_MAX_MS } from "../splash/latch";
import { DevtoolsOverlay } from "../devtools/overlay";
// biometric — begin
import type { AnyAuth } from "../auth/createAuth";
import { LockScreen } from "../auth/lock/LockScreen";
// biometric — end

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
  onFirstLoad = noop,
  reduceMotion,
}: {
  getRouter: () => AnyNitroRouter;
  /** The app's generated slots, which get a router each. */
  slots?: readonly SlotDefinition[];
  /** The cold-start splash from the plugin's `splash` option. */
  splash?: SplashConfig | undefined;
  /** Hides the native launch layer once the splash overlay's first frame has committed. */
  onSplashReady?: () => void;
  /**
   * Called once the first load settles, or after the static splash cap when it hangs, so a window
   * can keep its launch layer up until the first screen has something to show.
   */
  onFirstLoad?: () => void;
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
  const firstLoadReported = useRef(false);
  const reportFirstLoad = useRef(onFirstLoad);
  reportFirstLoad.current = onFirstLoad;
  useEffect(() => {
    const report = () => {
      if (firstLoadReported.current) return;
      firstLoadReported.current = true;
      reportFirstLoad.current();
    };
    if (loaded) {
      report();
      return;
    }
    const cap = setTimeout(report, DEFAULT_STATIC_MAX_MS);
    return () => clearTimeout(cap);
  }, [loaded]);
  useEffect(() => {
    if (!loaded || !splashHidden || marked.current) return;
    marked.current = true;
    startupMark("firstDraw");
  }, [loaded, splashHidden]);
  const [renderNavigator] = useState(() => createRenderNavigator(router));
  // biometric — begin
  // The built-in lock screen, unless the app routes to its own `lockRoute`.
  const lock = (router.routeTree?.options as { auth?: AnyAuth } | undefined)?.auth?.lock;
  const lockScreen = lock !== undefined && lock.options.lockRoute === undefined ? lock : undefined;
  // biometric — end
  return (
    <RouterContext.Provider value={router}>
      <NavigatorContext.Provider value={renderNavigator}>
        <SlotOutletContext.Provider value={renderSlot}>
          {splash === undefined && lockScreen === undefined && process.env.NODE_ENV === "production" ? (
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
              {/* biometric — begin: above the splash, so a cancelled cold-start prompt shows it at once. */}
              {lockScreen !== undefined && <LockScreen lock={lockScreen} />}
              {/* biometric — end */}
            </View>
          )}
        </SlotOutletContext.Provider>
      </NavigatorContext.Provider>
    </RouterContext.Provider>
  );
}
