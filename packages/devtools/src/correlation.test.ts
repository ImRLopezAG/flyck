import { afterEach, expect, it, vi } from "vite-plus/test";
import { createRootRoute, createRoute, createRouter, type AnyFlyck } from "flyck";
import { firstLoadSettled, recordPerf, type PerfSample } from "flyck/kit";
import { createCorrelationBuffer, observeCorrelations } from "./correlation";

afterEach(() => {
  vi.unstubAllGlobals();
});

const request: PerfSample = {
  id: 1,
  at: 110,
  kind: "network",
  source: "js",
  method: "GET",
  outcome: "ok",
  durationMs: 15,
};

it("aligns start-stamped events with end-stamped samples in either arrival order", () => {
  const buffer = createCorrelationBuffer(8);
  buffer.sample(request);
  buffer.event({
    at: 100,
    durationMs: 20,
    kind: "navigate",
    to: "/secret",
    from: "secret",
    source: "secret",
    middleware: [],
  });
  buffer.sample({
    id: 2,
    at: 122,
    kind: "query",
    source: "js",
    operation: "query",
    outcome: "ok",
    durationMs: 5,
    waitMs: 1,
  });
  buffer.sample({
    id: 3,
    at: 125,
    kind: "render",
    source: "js",
    label: "root",
    phase: "mount",
    actualMs: 4,
    baseMs: 4,
  });
  buffer.sample({
    id: 4,
    at: 130,
    kind: "frames",
    source: "native",
    windowMs: 15,
    intervals: 1,
    expectedIntervalMs: 15,
    meanIntervalMs: 15,
    maxIntervalMs: 15,
    lateIntervals: 0,
  });
  buffer.sample({
    id: 5,
    at: 120,
    kind: "navigation",
    source: "js",
    routeId: "secret",
    outcome: "resolved",
    durationMs: 20,
  });
  const timeline = buffer.snapshot();
  expect(JSON.stringify(timeline)).not.toContain("secret");
  expect(timeline[0]).toMatchObject({ startMs: 95, endMs: 110 });
  expect(timeline[1]).toMatchObject({ startMs: 100, endMs: 120 });
  expect(buffer.inferredOverlaps(timeline[1]!.id).map((s) => s.kind)).toEqual([
    "network",
    "query",
    "frames",
    "navigation",
  ]);
  expect(buffer.inferredOverlaps(timeline[4]!.id).map((s) => s.kind)).toContain("render");
});

it("deduplicates process samples relayed by multiple windows and evicts by arrival", () => {
  const buffer = createCorrelationBuffer(2);
  buffer.sample(request);
  buffer.sample({ ...request, id: 2 });
  buffer.sample({ ...request });
  buffer.sample({ ...request, id: 3, at: NaN });
  expect(buffer.snapshot().map((s) => s.id)).toEqual([1, 2]);
  buffer.sample({ ...request, id: 3 });
  expect(buffer.snapshot().map((s) => s.id)).toEqual([2, 3]);
  expect(buffer.inferredOverlaps(1)).toEqual([]);
});

it("observes real router and kit streams only in development and releases them on stop", async () => {
  const root = createRootRoute({} as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const next = createRoute({ getParentRoute: () => root, path: "next" } as never);
  const router = createRouter({ routeTree: root.addChildren([home, next]) } as never) as unknown as AnyFlyck;
  await firstLoadSettled(router);
  const original = globalThis.fetch;
  vi.stubGlobal("__DEV__", false);
  const inactive = observeCorrelations(router);
  expect(globalThis.fetch).toBe(original);
  vi.stubGlobal("__DEV__", true);
  const live = observeCorrelations(router);
  try {
    recordPerf(request);
    await router.navigate({ to: "/next" } as never);
    expect(live.snapshot().map((s) => s.kind)).toEqual(expect.arrayContaining(["network", "navigate"]));
    expect(inactive.snapshot()).toEqual([]);
  } finally {
    live.stop();
    live.stop();
    inactive.stop();
  }
  expect(globalThis.fetch).toBe(original);
  recordPerf(request);
  await router.navigate({ to: "/" } as never);
  expect(live.snapshot()).toEqual([]);
});
