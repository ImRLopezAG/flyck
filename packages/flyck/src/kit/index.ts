// Building blocks for first-party @flyck packages. Not part of the app-facing API: it may change in
// any release, which is why every @flyck package peers on flyck at the same version.
export { defineExtension, type RuntimeExtension } from "../extensions";
export { extensionRegistry } from "../extensions/registry";
export { loadHybrid } from "../native/hybrid";
export { useScreenKeyboard } from "../native/KeyboardScreen";
export { scrollDismissMode } from "../native/keyboard";
export { inMatchScope } from "../native/screenOptions";
export { latestRouter } from "../router/createRouter";
export { RouterContext } from "../router/context";
export { menuOf, useRouteActions, viewPropsOf, type MenuItem, type RouteAction } from "../navigation/action";
export { FocusChainContext, createFocusChain, type FocusChain, type Focusable } from "../navigation/focusChain";
export { iconName, type PlatformIcon } from "../navigation/icon";
export { hrefOf, type RouteTarget } from "../navigation/target";
export { TAP_TARGET_MINIMUM, useAuditedControl } from "../a11y/audit";
export { useScaledFontSize } from "../a11y/fontScale";
export { configureAccessibility, useAccessibility } from "../a11y/state";
export { AccessibleView, type AccessibleViewProps } from "../a11y/element";
export { provideNitroModule } from "../capabilities/define";
export { gateCapability } from "../capabilities/gate";
export {
  controlPalette,
  getTheme,
  paletteOf,
  registerTheme,
  subscribeTheme,
  useOptionalTheme,
  type ControlPalette,
  type ThemeHost,
} from "../theme/useTheme";
export { nativeControlPalette, nativeSystemColors } from "../theme/native";
export {
  connectThemeStyles,
  provideThemeStyles,
  themeVariables,
  type InspectedStyledView,
  type StyledViewInspector,
  type ThemeStyles,
} from "../theme/styles";
export { defineTheme, type ColorScheme, type Theme } from "../theme/defineTheme";
export { type QueuedToast } from "../toast/queue";
export {
  BUILT_IN_TOAST,
  resolveToast,
  usesSnackbar,
  type ResolvedToast,
  type ToastPosition,
  type ToastRootOption,
} from "../toast/resolve";
export * from "../toast/api";

// database — begin
export { ensureCrypto } from "../native/crypto";
export { networkState, subscribeNetwork } from "../state/network";
export { subscribeAppState } from "../state/appState";
export {
  mutationStorage,
  syncStatusSource,
  connectOfflineMutations,
  findOfflineMutation,
  OFFLINE_SCOPE,
} from "../state/sync";
export { randomId } from "../state/randomId";
export type { NavigationSpan } from "../router/instrumentation";
export { emitSyncSpan, observeSyncSpans } from "../state/syncEvents";
// database — end

// forms — begin
export { getTranslator } from "../extensions/presentation";
export { ScreenContext } from "../native/screenEvents";
// forms — end

// share — begin
export { linkPolicy } from "../linking/routeLinking";
// share — end

// activity and notifications — begin
export { primaryWindow, focusedWindowOf, reportAppState, resetAppStates } from "../state/appState";
export {
  SOURCE_PARAM,
  sourceMarker,
  setSourceToken,
  setIncomingUrlSource,
  type IncomingUrl,
  type IncomingUrlSource,
} from "../linking/linking";
export { toastQueue } from "../toast/api";
export { attachSlots } from "../slots/slotRouter";
export { firstLoadSettled } from "../splash/firstLoad";
// activity and notifications — end

// auth — begin
export { currentAuth, observeAuth, publishAuth, type AuthSummary } from "../extensions/session";
export { safeRedirect } from "../linking/safeRedirect";
export { DEEP_LINK_STATE } from "../history/outletHistory";
export type { AppState } from "../state/appState";
// auth — end

// flags and purchases — begin
export { ownOptions, withMiddleware } from "../middleware/compose";
// flags and purchases — end
// telemetry — begin
export {
  installInstrumentation,
  instrumentationOf,
  installStartupObserver,
  observeInstrumentation,
  publishInstrumentation,
  observeTelemetry,
  publishTelemetry,
  type InstrumentationEvent,
  type RouterInstrumentation,
  type TelemetryEvent,
  type NavigationBreadcrumb,
} from "../router/instrumentation";
export { observeMiddleware } from "../middleware/compose";
export type { OutletEntry } from "../history/outletHistory";
export type { SubscribableStore } from "../router/useSelector";
// telemetry — end

// inspector and harness — begin
export * from "../native/inspection";
export { createOutletTree, isRedirectState } from "../history/outletHistory";
export type { OutletTree } from "../history/outletHistory";
export { nativeKeyOf, visibleNativeKeys, NATIVE_KEY_PARAM } from "../native/reconciler";
export type { NativeLayout, NativeState } from "../native/reconciler";
export type { SlotDefinition } from "../slots/slotRouter";
export { incomingUrlSource, pluginPrefixes } from "../linking/linking";
export type { OpenUrlOptions, RouterLinkingOptions } from "../linking/linking";
export { reportNetwork, type NetworkState } from "../state/network";
export { setNavigationStateStore } from "../restore/snapshot";
export type { NavigationStateStore, RestoreStateOptions, SavedNavigationState } from "../restore/snapshot";
export { createNativeThemeHost } from "../theme/native";
export type { ThemeDefinition } from "../theme/defineTheme";
export { hasTheme } from "../theme/useTheme";
export { auditIssues, subscribeAudit, type AccessibilityIssue } from "../a11y/audit";
export { themeStyles } from "../theme/styleHooks";
export { isNotFound } from "../router/context";
export type { MiddlewareTiming } from "../middleware/compose";
export type { IncomingUrls } from "../specs/IncomingUrls.nitro";
export type { NavigationState } from "../specs/NavigationState.nitro";
export type {
  InspectedAccessibility,
  InspectedFrame,
  InspectedHit,
  InspectedNativeView,
  TapCaptureSubscription,
  TapPoint,
  ViewInspector,
} from "../specs/ViewInspector.nitro";
// inspector and harness — end

// perf — begin
export {
  installFetchProfiler,
  isDevelopment,
  observePerf,
  perfActive,
  perfEarlyDropped,
  perfNow,
  profileFetch,
  profileNavigations,
  recordPerf,
  resetPerf,
  sampleRuntimeMetrics,
  sanitizePerf,
  sanitizeRouteId,
  type DatabaseOperation,
  type GpuMeasure,
  type HttpMethod,
  type NavigationOutcome,
  type NetworkOutcome,
  type PerfInput,
  type PerfSample,
  type PerfSource,
  type StartupMark,
  type UnavailableMetric,
  type UnavailableReason,
  type PackageInitPhase,
  type PerfPackage,
  type StallAttribution,
  type StallPhase,
} from "./perf";
// perf — end

// lifetimes — begin
export {
  LIFETIME_GRACE_MS,
  lifetimesActive,
  observeLifetimes,
  watchNativeViewRelease,
  type LifetimeEvidence,
  type LifetimeHolds,
  type LifetimeReport,
  type LifetimeSubject,
  type LifetimeUntrackedReason,
} from "./lifetimes";
// lifetimes — end
