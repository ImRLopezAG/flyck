import { Networking, RequestMethod } from "nitro-networking";
import type { TelemetryAdapter } from "../events";
export interface PostHogOptions {
  apiKey: string;
  host?: string;
  /** Stable installation id, generated and persisted by the app. identify() overrides it per event. */
  distinctId: string;
  fetch?: typeof globalThis.fetch;
}
/** Uses PostHog's batch API; retries are owned by the consent-gated durable router queue. */
export function posthog(options: PostHogOptions): TelemetryAdapter {
  if (!options.apiKey || !options.distinctId) throw new Error("PostHog requires apiKey and a stable distinctId.");
  const host = new URL(options.host ?? "https://us.i.posthog.com");
  if (!["https:", "http:"].includes(host.protocol)) throw new Error("PostHog host must use HTTP(S).");
  return {
    name: "posthog",
    async send(events) {
      const batch = events
        .filter((event) => ["screen_view", "event", "identify"].includes(event.type))
        .map((event) => ({
          event: event.type === "screen_view" ? "$screen" : event.type === "identify" ? "$identify" : event.name,
          distinct_id: event.userId ?? options.distinctId,
          timestamp: new Date(event.timestamp).toISOString(),
          properties: {
            ...event.properties,
            route: event.routeId,
            $insert_id: event.id,
            ...(event.type === "screen_view" ? { $screen_name: event.name } : {}),
            ...(event.type === "identify" ? { $anon_distinct_id: options.distinctId } : {}),
          },
        }));
      if (!batch.length) return;
      const url = new URL("/batch/", host).href;
      const body = JSON.stringify({ api_key: options.apiKey, batch });
      const headers = { "Content-Type": "application/json" };
      const response = options.fetch
        ? await options.fetch(url, { method: "POST", headers, body })
        : await Networking.fetch(url, { method: RequestMethod.POST, headers, body });
      if (!response.ok) throw new Error(`PostHog rejected telemetry (${response.status}).`);
    },
  };
}
