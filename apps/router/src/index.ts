// Prototype surface for the sync-lab app; the public router API replaces it.
// Must stay the first import: it defines symbols router-core reads when it loads.
export { polyfilled } from "./polyfills";
export { createOutletTree } from "./history/outletHistory";
export type { OutletEntry, OutletTree, OutletTreeOptions, OutletTreeSnapshot } from "./history/outletHistory";
export { createReconciler, NATIVE_KEY_PARAM, nativeKeyOf, SCREEN_ROUTE, visibleNativeKeys } from "./native/reconciler";
export type { NativeAction, NativeLayout, NativeState, Reconciler } from "./native/reconciler";
export { connectRouter, createRouterCore, linkSlotRouter, missingRuntimeGlobals } from "./router/runtime";
export type { AnyRouterCore } from "./router/runtime";
