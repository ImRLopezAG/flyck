import { createServer } from "node:http";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { sentry, stackFrames } from "./sentry";
import { posthog } from "./posthog";
import type { TelemetryEvent } from "./events";
import { createTelemetry } from "./core";
vi.mock("nitro-networking", () => ({
  Networking: {
    fetch: (url: string, options: { body: string; headers: Record<string, string> }) =>
      globalThis.fetch(url, { ...options, method: "POST" }),
  },
  RequestMethod: { POST: 1 },
}));
const close: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of close.splice(0)) await stop();
});
async function endpoint(status = 200) {
  const bodies: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += String(chunk);
    });
    req.on("end", () => {
      bodies.push(body);
      res.writeHead(status);
      res.end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  close.push(() => new Promise((resolve) => server.close(() => resolve())));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No port");
  return { url: `http://127.0.0.1:${address.port}`, bodies };
}
const event: TelemetryEvent = {
  id: "a".repeat(32),
  type: "error",
  name: "error",
  timestamp: 1000,
  routeId: "/notes/$id",
  traceId: "b".repeat(32),
  properties: { message: "broken", stack: "Error: broken\n    at loader (app.js:3:5)" },
  breadcrumbs: [{ routeId: "/notes", timestamp: 500, traceId: "c".repeat(32) }],
};
it("bridges a Sentry envelope and shared native breadcrumbs only after consent", async () => {
  const mock = await endpoint();
  const breadcrumbs: unknown[] = [];
  const adapter = sentry({
    release: "app@1",
    dist: "ios-1",
    bridge: {
      addBreadcrumb: (crumb) => {
        breadcrumbs.push(crumb);
      },
      captureEnvelope: async (body) => {
        const result = await fetch(mock.url, { method: "POST", body });
        if (!result.ok) throw new Error("rejected");
      },
    },
  });
  const data = new Map<string, string>();
  const client = createTelemetry(
    { adapters: [adapter] },
    {
      getString: (k) => data.get(k),
      set: (k, v) => {
        data.set(k, v);
      },
    },
  );
  client.record(event);
  await client.flush();
  expect(mock.bodies).toEqual([]);
  expect(breadcrumbs).toEqual([]);
  client.setConsent(true);
  await client.flush();
  // Events recorded before consent are dropped, not held for later.
  expect(mock.bodies).toEqual([]);
  // A current timestamp: the queue drops events older than its age bound.
  const fresh: TelemetryEvent = { ...event, timestamp: Date.now() };
  client.record(fresh);
  await client.flush();
  expect(mock.bodies).toHaveLength(1);
  const [header, item, payload] = mock.bodies[0]!.split("\n").map((text) => JSON.parse(text));
  expect(header.event_id).toBe(event.id);
  expect(item.type).toBe("event");
  expect(payload).toMatchObject({
    release: "app@1",
    dist: "ios-1",
    tags: { route: "/notes/$id" },
    contexts: { trace: { trace_id: event.traceId } },
    exception: {
      values: [{ value: "broken", stacktrace: { frames: [{ filename: "app:///app.js", lineno: 3, colno: 5 }] } }],
    },
  });
  expect(breadcrumbs).toHaveLength(1);
});
it("posts PostHog screen views and events with route patterns and stable ids", async () => {
  const mock = await endpoint();
  const adapter = posthog({ apiKey: "test-key", host: mock.url, distinctId: "installation" });
  await adapter.send([
    { ...event, type: "screen_view", name: "Note", userId: "user" },
    { ...event, type: "event", name: "saved" },
  ]);
  expect(JSON.parse(mock.bodies[0]!)).toMatchObject({
    api_key: "test-key",
    batch: [
      {
        event: "$screen",
        distinct_id: "user",
        properties: { $screen_name: "Note", route: "/notes/$id", $insert_id: event.id },
      },
      { event: "saved", distinct_id: "installation" },
    ],
  });
});
it("retains rejected adapter batches for retry", async () => {
  const mock = await endpoint(503);
  const adapter = posthog({ apiKey: "key", host: mock.url, distinctId: "device" });
  await expect(adapter.send([{ ...event, type: "event" }])).rejects.toThrow("503");
});

it("normalizes installed Hermes paths to the uploaded artifact URL", () => {
  for (const filename of ["file:///private/App.app/main.hbc", "/data/user/0/app/files/main.hbc", "main.hbc"]) {
    expect(stackFrames(`loader@${filename}:1:123`)).toEqual([
      { function: "loader", filename: "app:///main.hbc", lineno: 1, colno: 123, in_app: true },
    ]);
  }
  expect(stackFrames("loader@http://localhost:8081/main.js:2:3")[0]?.filename).toBe("http://localhost:8081/main.js");
});

it("gives each Sentry envelope item the byte length of its payload, which the native SDK needs to parse it", async () => {
  const bodies: string[] = [];
  const adapter = sentry({
    release: "app@1",
    bridge: { addBreadcrumb: () => {}, captureEnvelope: (body) => void bodies.push(body) },
  });
  await adapter.send([{ ...event, properties: { message: "rompió — ü", stack: "Error: x\n    at f (app.js:1:2)" } }]);
  const [, item, payload] = bodies[0]!.split("\n");
  expect(JSON.parse(item!).length).toBe(new TextEncoder().encode(payload!).length);
});
