import { startupMark } from "../router/instrumentation";
import { createElement, Profiler, useEffect, useRef, useState, type ReactNode } from "react";
import { extensionRegistry, orderedOverlays } from "../extensions";
import { createRenderNavigator } from "../native/navigators";
import type { AnyFlyck } from "../router/createRouter";
import { NavigatorContext, RouterContext, SlotOutletContext } from "../router/context";
import { SlotOutlet } from "../native/SlotOutlet";
import { attachSlots, type SlotDefinition } from "../slots/slotRouter";
import type { SplashConfig } from "../splash/SplashOverlay";
import { View } from "nitro-ui-renderer";
import { Matches } from "../router/Matches";
import { firstLoadSettled } from "./firstLoad";
import { DEFAULT_STATIC_MAX_MS } from "./staticSplash";
// perf — begin
import { recordRootRender } from "../kit/perf";
/** Defined by the bundler: true in development, false in release builds, which drop the profiler. */
declare const __DEV__: boolean;
/** Wraps the app in a React Profiler in development, so the devtools stream gets root commit times. */
const profiled = (children: ReactNode): ReactNode =>
  typeof __DEV__ !== "undefined" && __DEV__ ? (
    <Profiler id="flyck.root" onRender={recordRootRender}>
      {children}
    </Profiler>
  ) : (
    children
  );
// perf — end
const renderSlot = (name: string) => <SlotOutlet name={name} />;
const noop = () => {};

/**
 * flyck's app root: creates the router once from the app's `getRouter`, and renders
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
  getRouter: () => AnyFlyck;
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
  const overlayProps = { router, splash, onSplashReady, onSplashHidden: () => setSplashHidden(true), reduceMotion };
  const overlays = orderedOverlays(
    extensionRegistry.extensions().flatMap((extension) => extension.overlays ?? []),
  ).filter((overlay) => overlay.enabled?.(overlayProps) ?? true);
  return (
    <RouterContext.Provider value={router}>
      <NavigatorContext.Provider value={renderNavigator}>
        <SlotOutletContext.Provider value={renderSlot}>
          {overlays.length === 0 ? (
            profiled(<Matches />)
          ) : (
            <View layout={{ flex: 1 }}>
              {profiled(<Matches />)}
              {overlays.map((overlay, index) => createElement(overlay.component, { ...overlayProps, key: index }))}
            </View>
          )}
        </SlotOutletContext.Provider>
      </NavigatorContext.Provider>
    </RouterContext.Provider>
  );
}
