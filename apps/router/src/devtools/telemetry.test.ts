import { expect, it, vi } from "vite-plus/test";
import { createTelemetry } from "../telemetry/core";
import type { TelemetryEvent } from "../telemetry/events";
import { observeTelemetry } from "./telemetry";

it("streams consented screen views and spans only in development and unsubscribes", () => {
  vi.stubGlobal("__DEV__", true);
  const values = new Map<string, string>();
  const client = createTelemetry(
    { adapters: [], consent: false },
    {
      getString: (key) => values.get(key),
      set: (key, value) => {
        values.set(key, value);
      },
    },
  );
  const events: TelemetryEvent[] = [];
  const stop = observeTelemetry((event) => events.push(event));
  try {
    client.record({ type: "screen_view", name: "Private" });
    expect(events).toEqual([]);
    client.setConsent(true);
    client.record({ type: "screen_view", name: "Note", routeId: "/notes/$id" });
    client.record({
      type: "trace",
      name: "navigation",
      spans: [
        {
          traceId: "1".repeat(32),
          spanId: "2".repeat(16),
          name: "loader",
          startTime: 10,
          endTime: 30,
          attributes: {},
          status: { code: "OK" },
        },
      ],
    });
    expect(events.map((event) => event.type)).toEqual(["screen_view", "trace"]);
    expect(events[1]?.spans?.[0]).toMatchObject({ startTime: 10, endTime: 30 });
    vi.stubGlobal("__DEV__", false);
    client.track("release");
    expect(events).toHaveLength(2);
    vi.stubGlobal("__DEV__", true);
    stop();
    client.track("unsubscribed");
    expect(events).toHaveLength(2);
  } finally {
    stop();
    vi.unstubAllGlobals();
  }
});
