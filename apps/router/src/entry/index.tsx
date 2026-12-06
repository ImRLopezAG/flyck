import { startupMark } from "../router/instrumentation";
// Defines what router-core reads when it loads, so it must evaluate before the app's router.
import "../polyfills";
import { Application, renderRoot, ViewController, Window } from "nitro-ui-renderer";
// The app's `src/router.tsx`, resolved by nitro-router/plugin from its `routerEntry` option.
import { getRouter } from "virtual:nitro-router/router-entry";
import { slots } from "virtual:nitro-router/slots";
import { splash } from "virtual:nitro-router/splash";
import { authCallbacks, prefixes } from "virtual:nitro-router/linking";
import { focusManager, onlineManager } from "virtual:nitro-router/query";
import { platform, theme } from "virtual:nitro-router/theme";
import { Platform } from "nitro-ui-core";
import { setIncomingUrlSource, setSourceToken } from "../linking/linking";
import { registerAuthCallbacks } from "../auth/callbacks"; // followups
import { createNativeLinking } from "../linking/native";
import { setQueryFocusManager } from "../state/focusManager";
import { createNativeAppState } from "../state/native";
// offline — begin
import { createNativeNetwork, setQueryOnlineManager } from "../state/network";
// offline — end
import { createNativeNavigationState } from "../restore/native";
import { setNavigationStateStore } from "../restore/snapshot";
import { createNativeThemeHost } from "../theme/native";
import { registerTheme } from "../theme/useTheme";
// styling — begin
import { connectThemeStyles } from "../theme/styles";
// styling — end
// native-ui — begin
import { connectDefaultFontSize, connectDefaultTextColor } from "../theme/textColor";
// native-ui — end
import { setWindowOpener } from "../window/openWindow";
import { Root } from "./Root";
// flags — begin
import { flags } from "virtual:nitro-router/flags";
import { registerFlagDeclaration } from "../flags/registry";
// flags — end
// i18n — begin
import { i18n } from "virtual:nitro-router/i18n-entry";
import { createNativeLocaleHost } from "../i18n/native";
import { registerI18n } from "../i18n/runtime/locale";
// i18n — end
// tasks — begin
import { tasks } from "virtual:nitro-router/tasks";
import { registerTasks } from "../tasks/registry";
// tasks — end
// notifications-routing — begin
import { createNativeNotificationEvents } from "../notifications/native";
import { setNotificationEvents } from "../notifications/routing";
import { mountToastOverlay } from "../ui/toast/overlay";
// notifications-routing — end

startupMark("bundleLoad");
// followups: before the launch URL is read, so a callback from a killed sign-in never routes.
registerAuthCallbacks(authCallbacks);
const nativeLinking = createNativeLinking();
// Installed before the app's router is created, so a cold start can wait for its launch URL.
setIncomingUrlSource(nativeLinking?.source, prefixes);
setSourceToken(nativeLinking?.installToken());
// notifications-routing — begin
// Before the router, which answers foreground notifications and hands actions to routes.
setNotificationEvents(createNativeNotificationEvents());
// Toasts render in their own windows, created when the first one shows.
mountToastOverlay({ reduceMotion: () => nativeLinking?.isReduceMotionEnabled() ?? false });
// notifications-routing — end
const nativeAppState = createNativeAppState();
setWindowOpener(nativeAppState === undefined ? undefined : (href) => nativeAppState.openWindow(href));
setNavigationStateStore(createNativeNavigationState());
setQueryFocusManager(focusManager);
// offline — begin
// Before the router, so its first screens and Query's online state start from the real network.
setQueryOnlineManager(onlineManager);
createNativeNetwork();
// offline — end
// Before the router, so route option functions and the first screens get the stored colour scheme.
if (theme !== undefined) registerTheme(theme, platform ?? Platform.OS, createNativeThemeHost());
// styling — begin
// Theme colours reach Tailwind and StyleX classes as root variables.
if (theme !== undefined) connectThemeStyles();
// styling — end
// native-ui — begin
// Before the first screen, so a bare Text starts in the theme's text colour, or the platform's.
connectDefaultTextColor();
connectDefaultFontSize();
// native-ui — end
// i18n — begin
// Before the router, so the OS per-app language's catalog starts loading; the splash waits for it.
if (i18n !== undefined) registerI18n(i18n, createNativeLocaleHost());
// i18n — end

// flags — begin
// Before the first load, which reads flag values against the declaration's kinds and defaults.
registerFlagDeclaration(flags);
// flags — end

// tasks — begin
// While the bundle evaluates, before any window: a background launch runs tasks with none.
registerTasks(tasks);
// tasks — end

Application.registerRoot((scene) => {
  nativeAppState?.connectWindow();
  const controller = new ViewController();
  // Android leaves the root clear, so the window's theme background, which follows the colour
  // scheme and is the system splash's colour, shows behind the screens instead of white.
  if (Platform.OS !== "android") controller.view.setBackgroundColor(0xffffffff);
  const window = new Window(scene, controller);
  // The launch layer stays until the splash overlay, which starts on a matching frame, commits.
  if (splash !== undefined) {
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
      splash={splash}
      onSplashReady={() => window.hideSplashScreen()}
      onFirstLoad={splash === undefined && Platform.OS === "android" ? () => window.hideSplashScreen() : undefined}
      reduceMotion={nativeLinking?.isReduceMotionEnabled() ?? false}
    />,
    controller,
  );
  return window;
});
