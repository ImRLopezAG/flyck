import "../polyfills";
import "../extensions/in-tree";
// The static splash overlay, which flyck keeps; `@flyck/splash` adds the intro video to it.
import "../splash/register";
import { extensionRegistry } from "../extensions";
import { startupMark } from "../router/instrumentation";
// perf — begin
import { timePackageInit } from "../kit/perf";
/** Defined by the bundler: true in development, false in release builds, which drop the timing. */
declare const __DEV__: boolean;
// perf — end
import { Application, renderRoot, ViewController, Window } from "nitro-ui-renderer";
// The app's `src/router.tsx`, resolved by flyck/plugin from its `routerEntry` option.
import { getRouter } from "virtual:flyck/router-entry";
import { slots } from "virtual:flyck/slots";
import { splash } from "virtual:flyck/splash";
import { authCallbacks, prefixes } from "virtual:flyck/linking";
import { focusManager, hasQuery, onlineManager } from "virtual:flyck/query";
import { platform, theme } from "virtual:flyck/theme";
import { hasDrawer } from "virtual:flyck/navigators";
import { Platform } from "nitro-ui-core";
import { setIncomingUrlSource, setSourceToken } from "../linking/linking";
import { createNativeLinking } from "../linking/native";
import { setQueryFocusManager } from "../state/focusManager";
import { createNativeAppState } from "../state/native";
// offline — begin
import { createNativeNetwork, setQueryOfflineMutations, setQueryOnlineManager } from "../state/network";
import { connectOfflineMutations } from "../state/sync";
// offline — end
import { DrawerNavigator } from "../native/drawer";
import { setDrawerNavigator } from "../native/navigators";
import { createNativeNavigationState } from "../restore/native";
import { setNavigationStateStore } from "../restore/snapshot";
import { setWindowOpener } from "../window/openWindow";
import { Root } from "./Root";

startupMark("bundleLoad");
// followups: before the launch URL is read, so a callback from a killed sign-in never routes.

const nativeLinking = createNativeLinking();
// Installed before the app's router is created, so a cold start can wait for its launch URL.
setIncomingUrlSource(nativeLinking?.source, prefixes);
setSourceToken(nativeLinking?.installToken());
const nativeAppState = createNativeAppState();
setWindowOpener(nativeAppState === undefined ? undefined : (href) => nativeAppState.openWindow(href));
setNavigationStateStore(createNativeNavigationState());
setQueryFocusManager(focusManager);
// Only a route tree with a `navigator: "drawer"` layout ships the drawer.
setDrawerNavigator(hasDrawer ? DrawerNavigator : undefined);
// offline — begin
// Before the router, so its first screens and Query's online state start from the real network.
setQueryOnlineManager(onlineManager);
// The offline mutation queue only serves TanStack Query; an app without it doesn't ship the queue.
setQueryOfflineMutations(hasQuery ? connectOfflineMutations : undefined);
createNativeNetwork();
// offline — end
for (const extension of extensionRegistry.extensions()) {
  const bootstrap = () =>
    extension.bootstrap?.({
      authCallbacks,
      theme,
      platform: platform ?? Platform.OS,
      reduceMotion: () => nativeLinking?.isReduceMotionEnabled() ?? false,
    });
  // perf — begin
  const timed = typeof __DEV__ !== "undefined" && __DEV__ && extension.bootstrap !== undefined;
  // perf — end
  if (timed) timePackageInit(extension.name, "bootstrap", bootstrap);
  else bootstrap();
}

// The splash belongs to the cold start; a window opened later shows its first screen straight away.
let coldStart = true;

Application.registerRoot((scene) => {
  nativeAppState?.connectWindow();
  const windowSplash = coldStart ? splash : undefined;
  coldStart = false;
  const controller = new ViewController();
  // Android leaves the root clear, so the window's theme background, which follows the colour
  // scheme and is the system splash's colour, shows behind the screens instead of white.
  if (Platform.OS !== "android") controller.view.setBackgroundColor(0xffffffff);
  const window = new Window(scene, controller);
  // The launch layer stays until the splash overlay, which starts on a matching frame, commits.
  if (windowSplash !== undefined) {
    startupMark("splash");
    window.showSplashScreen("launch_screen");
  } else if (Platform.OS === "android") {
    // Without a splash, Android's launch layer would end on the first layout of an empty root; it
    // stays until the first screen has loaded instead.
    window.showSplashScreen("launch_screen");
  }
  renderRoot(
    <Root
      getRouter={getRouter}
      slots={slots}
      splash={windowSplash}
      onSplashReady={() => window.hideSplashScreen()}
      onFirstLoad={
        windowSplash === undefined && Platform.OS === "android" ? () => window.hideSplashScreen() : undefined
      }
      reduceMotion={nativeLinking?.isReduceMotionEnabled() ?? false}
    />,
    controller,
  );
  return window;
});
