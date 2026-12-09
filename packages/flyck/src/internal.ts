// Unstable internals for the sync regression lab; not part of the public API.
import "./polyfills";
// The lab's device tests render without the app entry, so they need the built-in features registered.
import "./extensions/in-tree";

export { polyfilled } from "./polyfills";
export { RouterContext, MatchContext } from "./router/context";
export { createOutletTree } from "./history/outletHistory";
export type { OutletEntry, OutletTree, OutletTreeOptions, OutletTreeSnapshot } from "./history/outletHistory";
export { createReconciler, NATIVE_KEY_PARAM, nativeKeyOf, SCREEN_ROUTE, visibleNativeKeys } from "./native/reconciler";
export type { NativeAction, NativeLayout, NativeState, Reconciler } from "./native/reconciler";
export { linkSlotRouter, missingRuntimeGlobals } from "./router/runtime";
export { Root } from "./entry/Root";
export { drawerSnapshots, type DrawerSnapshot } from "./native/drawer";
export { HostingProbe, type HostingProbeProps } from "./extensions/hostingProbe";
/** Time spent by every hosting probe since the last reset, in milliseconds. */
export interface HostingTimings {
  created: number;
  creationMs: number;
  measured: number;
  measureMs: number;
}
export { registerTheme, getTheme } from "./extensions/presentation";
export { createNativeThemeHost } from "./extensions/presentation";
// styling — begin
export { connectThemeStyles, themeVariables } from "./extensions/presentation";
// styling — end
// screen-security — begin
export { screenSecurityHost } from "./screen/state";
// screen-security — end
// accessibility — begin
export { configureAccessibility, getAccessibility, accessibilityHost } from "./a11y/state";
export { auditIssues, resetAudit } from "./a11y/audit";
export { renderedFontSize } from "./a11y/fontScale";
// accessibility — end
