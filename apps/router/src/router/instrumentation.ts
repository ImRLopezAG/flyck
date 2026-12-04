import type { AnyRouteMatch } from "@tanstack/router-core";
import type { OutletEntry } from "../history/outletHistory";
import type { AnyNitroRouter } from "./createRouter";

/** Optional instrumentation is installed by the app plugin, before any routers are created. */
export interface RouterInstrumentation {
  focus(entry: OutletEntry, match: AnyRouteMatch): void;
  blur(key: string): void;
  nativeState(): void;
  press(): void;
  captureError(error: unknown, routeId: string, source: string): void;
  dispose(): void;
}
let factory: ((router: AnyNitroRouter, slot: string | undefined) => RouterInstrumentation | undefined) | undefined;
const connections = new WeakMap<object, RouterInstrumentation>();

export function installInstrumentation(next: typeof factory) {
  factory = next;
}
export function connectInstrumentation(router: AnyNitroRouter, slot: string | undefined) {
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
