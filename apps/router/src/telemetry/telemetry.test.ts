import { describe, expect, it } from "vite-plus/test";
import { createTelemetry, type TelemetryEvent, type TelemetryStorage } from "./core";

const storage = (): TelemetryStorage => {
  const values = new Map<string, string>();
  return {
    getString: (key) => values.get(key),
    set: (key, value) => {
      values.set(key, value);
    },
  };
};

describe("telemetry delivery", () => {
  // auth — begin
  it("stops tagging events with the user once the identity is reset on sign-out", async () => {
    const sent: TelemetryEvent[] = [];
    const client = createTelemetry(
      { adapters: [{ name: "test", send: (events) => void sent.push(...events) }], consent: true },
      storage(),
    );
    client.identify("ada");
    client.track("signed in");
    client.resetIdentity();
    client.track("signed out");
    await client.flush();
    expect(sent.map((event) => [event.name, event.userId])).toEqual([
      ["identify", "ada"],
      ["signed in", "ada"],
      ["signed out", undefined],
    ]);
  });
  // auth — end

  it("persists consent and offline events, then batches them on reconnect", async () => {
    const store = storage();
    const batches: readonly TelemetryEvent[][] = [];
    const adapter = {
      name: "test",
      send: async (events: TelemetryEvent[]) => {
        (batches as TelemetryEvent[][]).push(events);
      },
    };
    const first = createTelemetry({ adapters: [adapter], consent: false }, store);
    first.setOnline(false);
    first.track("saved", { count: 1 });
    first.identify("user-1");
    await first.flush();
    expect(batches).toEqual([]);
    first.setConsent(true);
    expect(batches).toEqual([]);
    const restarted = createTelemetry({ adapters: [adapter], consent: false }, store);
    await restarted.flush();
    expect(batches[0]?.map((event) => event.type)).toEqual(["event", "identify"]);
    expect(store.getString("consent")).toBe("true");
    restarted.setOnline(false);
    restarted.track("offline");
    restarted.setOnline(true);
    await restarted.flush();
    expect(batches[1]?.[0]?.name).toBe("offline");
  });

  it("retains failed deliveries and events appended during an in-flight batch", async () => {
    let release!: () => void;
    let calls = 0;
    const received: string[] = [];
    const client = createTelemetry(
      {
        consent: true,
        adapters: [
          {
            name: "test",
            async send(events) {
              if (++calls === 1) throw new Error("offline");
              received.push(...events.map((event) => event.name));
              if (calls === 2)
                await new Promise<void>((resolve) => {
                  release = resolve;
                });
            },
          },
        ],
      },
      storage(),
    );
    client.track("one");
    await client.flush();
    const flush = client.flush();
    await Promise.resolve();
    client.track("two");
    release();
    await flush;
    await client.flush();
    expect(received).toEqual(["one", "two"]);
  });
});
