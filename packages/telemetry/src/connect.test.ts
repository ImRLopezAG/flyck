import "../test/register";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { redirect } from "@tanstack/router-core";
import { createMiddleware } from "flyck";
import { createRouter, type AnyFlyck } from "flyck";
import { createRootRoute, createRoute } from "flyck";
import { installInstrumentation, instrumentationOf } from "flyck/kit";
import { reportAppState } from "flyck/kit";
import { createTelemetry, type TelemetryEvent } from "./core";
import { connectTelemetry } from "./connect";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));
const routers: AnyFlyck[] = [];
afterEach(() => {
  for (const router of routers.splice(0)) router.disconnect();
  installInstrumentation(undefined);
});
function setup(sample = 1) {
  const events: TelemetryEvent[] = [];
  const values = new Map<string, string>();
  const options = {
    consent: true,
    adapters: [
      {
        name: "test",
        send(batch: TelemetryEvent[]) {
          events.push(...batch);
        },
      },
    ],
    sampleRate: { performance: sample },
  };
  const client = createTelemetry(options, {
    getString: (key) => values.get(key),
    set: (key, value) => {
      values.set(key, value);
    },
  });
  installInstrumentation((router, slot) => connectTelemetry(router, client, options, slot));
  return { client, events };
}

describe("router telemetry", () => {
  it("counts a preload as a hit once, for the navigation that consumes it", async () => {
    const { client, events } = setup();
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/" });
    const note = createRoute({ getParentRoute: () => root, path: "note", loader: () => "data" });
    const router = createRouter({ routeTree: root.addChildren([home, note]), initialHref: "/" });
    routers.push(router as AnyFlyck);
    await settle();
    await router.preloadRoute({ to: "/note" } as never);
    for (const to of ["/note", "/", "/note"]) {
      await router.navigate({ to } as never);
      await settle();
      instrumentationOf(router as AnyFlyck)?.nativeState();
    }
    await client.flush();
    const hits = events
      .filter((event) => event.type === "trace" && event.routeId === "/note")
      .map((event) => event.spans?.find((span) => span.name === "preload")?.attributes.hit);
    expect(hits).toEqual([true, false]);
  });

  it("records the screen being entered, by leaf route id, excluding layout views and params", async () => {
    const { client, events } = setup();
    const root = createRootRoute({ navigator: "tabs" });
    const tab = createRoute({ getParentRoute: () => root, path: "notes" });
    const index = createRoute({ getParentRoute: () => tab, path: "/", telemetry: { track: false } });
    const note = createRoute({ getParentRoute: () => tab, path: "$id" });
    const hidden = createRoute({ getParentRoute: () => tab, path: "hidden", telemetry: { track: false } });
    const router = createRouter({
      routeTree: root.addChildren([tab.addChildren([index, note, hidden])]),
      initialHref: "/notes",
    });
    routers.push(router as AnyFlyck);
    await settle();
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await settle();
    await client.flush();
    // Recorded on arrival, not one navigation later when the screen is left.
    const views = events.filter((event) => event.type === "screen_view");
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      routeId: "/notes/$id",
      name: "/notes/$id",
      properties: { navigator: "stack", tab: "/notes" },
    });
    expect(views[0]?.properties).not.toHaveProperty("durationMs");
    expect(views[0]?.properties).not.toHaveProperty("params");
    expect(views[0]?.properties).not.toHaveProperty("id");
    expect(events.some((event) => event.name === "screen_leave")).toBe(false);

    await router.navigate({ to: "/notes/hidden" } as never);
    await settle();
    await client.flush();
    expect(events.filter((event) => event.type === "screen_view")).toHaveLength(1);
    expect(events.find((event) => event.name === "screen_leave")).toMatchObject({
      type: "event",
      routeId: "/notes/$id",
      properties: { screen: "/notes/$id", navigator: "stack", tab: "/notes", durationMs: expect.any(Number) },
    });
  });

  it("records no error while navigating between healthy screens", async () => {
    const { client, events } = setup();
    const root = createRootRoute();
    const a = createRoute({ getParentRoute: () => root, path: "a", loader: () => "a" });
    const b = createRoute({ getParentRoute: () => root, path: "b", beforeLoad: () => ({}) });
    const router = createRouter({ routeTree: root.addChildren([a, b]), initialHref: "/a" });
    routers.push(router as AnyFlyck);
    await settle();
    for (const to of ["/b", "/a", "/b"]) {
      await router.navigate({ to } as never);
      await settle();
    }
    await client.flush();
    expect(events.filter((event) => event.type === "error")).toEqual([]);
    expect(events.filter((event) => event.type === "screen_view").map((event) => event.routeId)).toEqual([
      "/a",
      "/b",
      "/a",
      "/b",
    ]);
  });

  it("links loader errors to spans and keeps only the last 20 route breadcrumbs", async () => {
    const { client, events } = setup();
    const root = createRootRoute();
    const note = createRoute({
      getParentRoute: () => root,
      path: "notes/$id",
      beforeLoad: () => ({}),
      loader: ({ params }) => {
        if (params.id === "bad") throw new Error("loader failed");
        return null;
      },
    });
    const router = createRouter({ routeTree: root.addChildren([note]), initialHref: "/notes/0" });
    routers.push(router as AnyFlyck);
    await settle();
    for (let index = 1; index <= 21; index++)
      await router.navigate({ to: "/notes/$id", params: { id: String(index) } } as never);
    await router.navigate({ to: "/notes/$id", params: { id: "bad" } } as never);
    await settle();
    instrumentationOf(router)?.nativeState();
    await client.flush();
    const errors = events.filter((event) => event.type === "error");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ routeId: "/notes/$id", traceId: expect.stringMatching(/^[a-f0-9]{32}$/) });
    expect(errors[0]?.breadcrumbs).toHaveLength(20);
    expect(errors[0]?.spans?.map((span) => span.name)).toContain("beforeLoad:/notes/$id");
    expect(errors[0]?.spans?.map((span) => span.name)).toContain("loader:/notes/$id");
  });

  it("samples out performance traces and flushes on app background", async () => {
    const { client, events } = setup(0);
    const root = createRootRoute();
    const page = createRoute({ getParentRoute: () => root, path: "page" });
    const router = createRouter({
      routeTree: root.addChildren([page]),
      initialHref: "/page",
      windowId: "telemetry-test",
    });
    routers.push(router as AnyFlyck);
    await settle();
    instrumentationOf(router)?.nativeState();
    client.track("background-batch");
    reportAppState("telemetry-test", "background");
    await settle();
    expect(events.filter((event) => event.type === "trace")).toEqual([]);
    expect(events.some((event) => event.name === "background-batch")).toBe(true);
  });
});

describe("telemetry lifecycle timing", () => {
  it("keeps loader and middleware spans when native acknowledges a pending screen first", async () => {
    const { client, events } = setup();
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      release = resolve;
    });
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/" });
    const slow = createRoute({
      getParentRoute: () => root,
      path: "slow",
      pendingMs: 0,
      middleware: [createMiddleware().handler(({ next }) => next())],
      loader: async () => {
        await ready;
        return "loaded";
      },
    });
    const router = createRouter({ routeTree: root.addChildren([home, slow]), initialHref: "/" });
    routers.push(router as AnyFlyck);
    await settle();
    const navigating = router.navigate({ to: "/slow" } as never);
    await settle();
    instrumentationOf(router)?.nativeState();
    release();
    await navigating;
    await settle();
    await client.flush();
    const trace = events.find((event) => event.type === "trace" && event.routeId === "/slow");
    expect(trace?.spans?.map((span) => span.name)).toContain("loader:/slow");
    expect(trace?.spans?.map((span) => span.name)).toContain("middleware");
  });

  it("allows explicit screen properties and names", async () => {
    const { client, events } = setup();
    const root = createRootRoute();
    const note = createRoute({
      getParentRoute: () => root,
      path: "notes/$id",
      loader: () => "data",
      telemetry: {
        name: "Note",
        properties: ({ params, loaderData }) => ({ selectedId: params.id, data: loaderData }),
      },
    });
    const home = createRoute({ getParentRoute: () => root, path: "/" });
    const router = createRouter({ routeTree: root.addChildren([note, home]), initialHref: "/notes/42" });
    routers.push(router as AnyFlyck);
    await settle();
    await client.flush();
    expect(events.find((event) => event.type === "screen_view")).toMatchObject({
      name: "Note",
      properties: { selectedId: "42", data: "data" },
    });
  });

  it("reports one redirect loop with route patterns", async () => {
    const { client, events } = setup();
    let attempts = 0;
    const root = createRootRoute();
    const a = createRoute({
      getParentRoute: () => root,
      path: "a",
      beforeLoad: () => {
        if (++attempts < 5) throw redirect({ to: "/b" } as never);
      },
    });
    const b = createRoute({
      getParentRoute: () => root,
      path: "b",
      beforeLoad: () => {
        throw redirect({ to: "/a" } as never);
      },
    });
    const router = createRouter({ routeTree: root.addChildren([a, b]), initialHref: "/a" });
    routers.push(router as AnyFlyck);
    await settle();
    await client.flush();
    const errors = events.filter((event) => event.type === "error" && event.properties?.source === "redirectLoop");
    expect(errors).toHaveLength(1);
    expect(errors[0]?.properties?.message).toContain("/a -> /b -> /a");
  });
});

it("drops active screens and traces on revocation and skips private screen properties", async () => {
  const { client, events } = setup();
  const root = createRootRoute();
  let reads = 0;
  const home = createRoute({ getParentRoute: () => root, path: "/" });
  const hidden = createRoute({
    getParentRoute: () => root,
    path: "private",
    telemetry: { properties: () => ({ count: ++reads }) },
  });
  const router = createRouter({ routeTree: root.addChildren([home, hidden]), initialHref: "/" });
  routers.push(router as AnyFlyck);
  await settle();
  client.setConsent(false);
  await router.navigate({ to: "/private" } as never);
  await settle();
  client.setConsent(true);
  await client.flush();
  await router.navigate({ to: "/" } as never);
  await settle();
  await client.flush();
  expect(reads).toBe(0);
  expect(events.some((event) => event.routeId === "/private")).toBe(false);
  expect(events.some((event) => event.type === "screen_view" && event.routeId === "/")).toBe(true);
});
