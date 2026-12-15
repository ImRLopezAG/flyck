// Must stay the first import: it defines symbols router-core reads when it loads.
import "./polyfills";

export { Lifetime } from "./kit/lifetime";
export { createReadPool, type SafeRead } from "./kit/reads";
export { createRouter, Router } from "./router/createRouter";
export type { AnyFlyck, FlyckOptions } from "./router/createRouter";
export type { RestoreStateOptions } from "./restore/snapshot";
export type { InitialUrl, OpenUrlOptions, RouterLinkingOptions, UrlSource } from "./linking/linking";
export { createFileRoute } from "./router/fileRoute";
export { createLazyFileRoute } from "./router/lazyRoute";
export { warmRoute, type WarmLimits } from "./router/warm";
export { createRootRoute, createRootRouteWithContext, createRoute, RootRoute, Route } from "./router/route";
export {
  useCanGoBack,
  useLoaderData,
  useLoaderDeps,
  useMatch,
  useNavigate,
  useParams,
  useRouteContext,
  useRouter,
  useRouterState,
  useSearch,
} from "./router/hooks";
export { useSelector } from "./router/useSelector";
export { useScreenOptions } from "./native/screenOptions";
export type { BarItemScreenOptions, HeaderBarItem, SystemBarScreenOptions } from "./native/screenOptions";
// sheet-search — begin
export { useSheet, type SheetControls, type SheetDetent, type SheetOptions } from "./native/sheet";
export type {
  HeaderSearchOptions,
  HeaderSearchScope,
  HeaderSearchScreenOptions,
  SearchTranslate,
} from "./native/headerSearch";
// sheet-search — end
// accessibility — begin
export {
  AccessibleView,
  useAccessibility,
  useScaledFontSize,
  type A11yOptions,
  type AccessibilityElementProps,
  type AccessibilityState,
} from "./a11y";
// accessibility — end
// screen-security — begin
export { useScreenCapture, type ScreenCaptureEvent, type ScreenRecordingState } from "./screen/useScreenCapture";
export type { SecureOption } from "./screen/options";
// screen-security — end
export { useBlocker, useFocusEffect, useIsFocused, usePreventRemove } from "./native/screenEvents";
// tab-variants — begin
export {
  closeDrawer,
  drawerToggleItem,
  openDrawer,
  toggleDrawer,
  useDrawer,
  type DrawerControls,
} from "./native/drawer";
export type { DrawerIcon, DrawerItem, DrawerOptions, DrawerSection } from "./native/drawerOptions";
export { useTabAccessoryPlacement, type TabAccessoryPlacement } from "./native/tabAccessory";
export type { TabBarLabelVisibility, TabBarMinimizeBehavior } from "./native/tabBarTypes";
// tab-variants — end
export type { BlockerArgs } from "./native/screenEvents";
export { Link } from "./router/Link";
export type { LinkProps } from "./router/Link";
export { Matches, Outlet } from "./router/Matches";
export { DefaultError, DefaultNotFound, DefaultPending } from "./router/defaults";
export type {
  ErrorRouteComponent,
  NativeRouteEvents,
  NavigatorKind,
  NavigatorScreenOptions,
  NotFoundRouteComponent,
  Presentation,
  RouteComponent,
  RouteNavigators,
  RouteSlots,
  SlotElements,
  SlotNavigate,
  SlotNavigateOptions,
  SlotPaths,
  ScreenOptions,
} from "./router/augment";
export type { Register, RegisteredRouter } from "./router/register";
export type { PlatformVariants, VariantsAgree } from "./router/platform";
export type { FileRoutesByPath } from "@tanstack/router-core";
export { defer, isNotFound, isRedirect, notFound } from "@tanstack/router-core";
export { redirect } from "./middleware/redirect";
export type { NitroRedirectOptions } from "./middleware/redirect";
export { createMiddleware } from "./middleware/createMiddleware";
export type { AnyMiddleware, Middleware, MiddlewareContext, MiddlewareOptions } from "./middleware/createMiddleware";
export { openWindow, type WindowInfo } from "./window/openWindow";
export { useWindow } from "./window/useWindow";
export { defineTheme, getColorSchemePreference, setColorScheme, useTheme } from "./extensions/presentation";
export type {
  ColorScheme,
  ColorSchemePreference,
  RegisteredTheme,
  ResolvedColor,
  Theme,
  ThemeColors,
  ThemeColorValue,
  ThemeDefinition,
  ThemeTokens,
  UseThemeResult,
} from "./extensions/presentation";
export type { LayoutScreenOptions, ThemeOptionsArgs } from "./router/augment";

// extensions — begin
export { defineExtension, declareExtensionOptions } from "./extensions";
export type { RuntimeExtension, ExtensionGate, ExtensionOverlay, OverlayProps, OptionDeclaration } from "./extensions";
// extensions — end
