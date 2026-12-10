import { telemetry, type TelemetryAdapter, type TelemetryEvent } from "@flyck/telemetry";
import { setPreference } from "./preferences";

// Usage data, held on the device until the user agrees (Settings › Privacy › Share usage data, or
// the prompt after sign-in). The adapter keeps the latest events in memory for the devtools
// panel and tests; a real app would list Sentry or PostHog here (see @flyck/telemetry).

const recent: TelemetryEvent[] = [];

/** The latest events the adapter received, newest last; for devtools and tests. */
export const recentTelemetry = (): readonly TelemetryEvent[] => recent;

export const memoryAdapter: TelemetryAdapter = {
  name: "memory",
  send(events) {
    recent.push(...events);
    recent.splice(0, Math.max(0, recent.length - 100));
  },
};

/** Records the user's answer, here and in flyck's telemetry, which persists it. */
export function setTelemetryConsent(granted: boolean) {
  setPreference("telemetryConsent", granted);
  setPreference("telemetryAsked", true);
  telemetry.setConsent(granted);
}
