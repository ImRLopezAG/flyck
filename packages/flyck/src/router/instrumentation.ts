import type { AnyRouteMatch } from "@tanstack/router-core";
import type { OutletEntry } from "../history/outletHistory";
import type { AnyFlyck } from "./createRouter";

/** Optional instrumentation is installed by the app plugin, before any routers are created. */
export interface RouterInstrumentation {
  focus(entry: OutletEntry, match: AnyRouteMatch): void;
  blur(key: string): void;
  nativeState(): void;
  press(): void;
  captureError(error: unknown, routeId: string, source: string): void;
  dispose(): void;
}
let factory: ((router: AnyFlyck, slot: string | undefined) => RouterInstrumentation | undefined) | undefined;
const connections = new WeakMap<object, RouterInstrumentation>();

export function installInstrumentation(next: typeof factory) {
  factory = next;
}
export function connectInstrumentation(router: AnyFlyck, slot: string | undefined) {
  const connection = factory?.(router, slot);
  if (connection !== undefined) connections.set(router, connection);
  return connection;
}
export const instrumentationOf = (router: object) => connections.get(router);

let startupObserver: ((mark: "bundleLoad" | "splash" | "firstDraw") => void) | undefined;
export function installStartupObserver(observer: typeof startupObserver) {
  startupObserver = observer;
}
export function startupMark(mark: "bundleLoad" | "splash" | "firstDraw") {
  startupObserver?.(mark);
}

// extensions — begin
import { extensionRegistry } from "../extensions/registry";
import type { OutletTree } from "../history/outletHistory";
import type { NativeLayout, NativeState } from "../native/reconciler";

export interface NativeInspectorOptions {
  windowId: string;
  tree: OutletTree;
  layout: NativeLayout;
  router?: AnyFlyck;
}
export interface NativeInspector {
  reportNative(state: NativeState | undefined): void;
  dispose(): void;
}
const inactiveInspector: NativeInspector = { reportNative() {}, dispose() {} };
export function connectNativeInspector(options: NativeInspectorOptions): NativeInspector {
  return (
    extensionRegistry.service<(options: NativeInspectorOptions) => NativeInspector>("connectNativeInspector")?.(
      options,
    ) ?? inactiveInspector
  );
}
// extensions — end

// telemetry — begin
export type {
  TelemetryProperties,
  NavigationBreadcrumb,
  TelemetryEvent,
  NavigationSpan,
} from "./instrumentationEvents";
import type { TelemetryEvent } from "./instrumentationEvents";
const listeners = new Set<(event: TelemetryEvent) => void>();
/** A bounded, live-only development stream; it never persists records or sends to a vendor. */
export function observeTelemetry(listener: (event: TelemetryEvent) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function publishTelemetry(event: TelemetryEvent) {
  for (const listener of listeners) listener(event);
}
// telemetry — end

export { observeInstrumentation, publishInstrumentation, type InstrumentationEvent } from "./featureEvents";
