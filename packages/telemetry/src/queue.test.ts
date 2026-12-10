import { expect, it, vi } from "vite-plus/test";
import { createTelemetry } from "./core";
import { MAX_QUEUED_EVENTS, TelemetryQueue } from "./queue";
import type { TelemetryEvent } from "./events";

const memory = (initial: Record<string, string> = {}) => {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getString: (key: string) => values.get(key),
    set: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
  };
};
const event = (id: string, timestamp = Date.now()) => ({ id, timestamp, type: "event", name: id }) as TelemetryEvent;

it("drops events recorded without consent instead of queueing them", async () => {
  const storage = memory();
  const send = vi.fn();
  const client = createTelemetry({ consent: false, adapters: [{ name: "a", send }] }, storage);
  client.track("secret");
  await Promise.resolve();
  client.setConsent(true);
  await client.flush();
  expect(send).not.toHaveBeenCalled();
  expect(JSON.parse(storage.values.get("queue") ?? "[]")).toEqual([]);
});

it("clears the stored queue on revocation and stops after an in-flight send", async () => {
  const storage = memory();
  let release!: () => void;
  const a = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
  const b = vi.fn();
  const client = createTelemetry(
    {
      consent: true,
      adapters: [
        { name: "a", send: a },
        { name: "b", send: b },
      ],
    },
    storage,
  );
  client.setOnline(false);
  client.track("one");
  client.setOnline(true);
  const flushing = client.flush();
  client.setConsent(false);
  expect(JSON.parse(storage.values.get("queue")!)).toEqual([]);
  release();
  await flushing;
  expect(b).not.toHaveBeenCalled();
  expect(JSON.parse(storage.values.get("queue")!)).toEqual([]);
});

it("survives corrupt or malformed stored queues", () => {
  for (const saved of ["{not json", '{"a":1}', '[1, null, {"event":{}}]']) {
    const storage = memory({ queue: saved });
    const queue = new TelemetryQueue(storage, [{ name: "a", send: vi.fn() }], () => true);
    expect(queue.size).toBe(0);
    expect(storage.values.get("queue")).toBe("[]");
  }
});

it("prunes destinations of adapters that are no longer configured", async () => {
  const saved = [
    { event: event("gone"), destinations: ["removed"] },
    { event: event("kept"), destinations: ["removed", "a"] },
  ];
  const send = vi.fn();
  const queue = new TelemetryQueue(memory({ queue: JSON.stringify(saved) }), [{ name: "a", send }], () => true);
  expect(queue.size).toBe(1);
  await queue.flush();
  expect(send).toHaveBeenCalledWith([expect.objectContaining({ id: "kept" })]);
  expect(queue.size).toBe(0);
});

it("bounds the queue by count and age and batches writes", async () => {
  const storage = memory();
  const queue = new TelemetryQueue(storage, [{ name: "a", send: vi.fn() }], () => false);
  queue.push(event("old", 0));
  for (let i = 0; i < MAX_QUEUED_EVENTS + 5; i++) queue.push(event(String(i)));
  expect(queue.size).toBe(MAX_QUEUED_EVENTS);
  expect(storage.set).not.toHaveBeenCalled();
  await Promise.resolve();
  expect(storage.set).toHaveBeenCalledTimes(1);
  const stored = JSON.parse(storage.values.get("queue")!) as { event: TelemetryEvent }[];
  expect(stored[0]?.event.id).toBe("5");
});
