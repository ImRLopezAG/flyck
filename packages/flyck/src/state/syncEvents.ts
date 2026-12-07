import type { NavigationSpan } from "../router/instrumentation";

const spans = new Set<(span: NavigationSpan) => void>();
export function observeSyncSpans(listener: (span: NavigationSpan) => void) {
  spans.add(listener);
  return () => void spans.delete(listener);
}
export function emitSyncSpan(span: NavigationSpan) {
  for (const listener of spans) {
    try {
      listener(span);
    } catch (error) {
      console.error("flyck: sync telemetry failed", error);
    }
  }
}
