import type { TelemetryEvent } from "../telemetry/events";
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
