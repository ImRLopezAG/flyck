import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { PerfSample } from "flyck/kit";

// Nitro UI's networking WebSocket, reduced to what the bus socket uses.
const { FakeSocket } = vi.hoisted(() => {
  class FakeSocket {
    static last: FakeSocket | undefined;
    sent: string[] = [];
    closed = false;
    private listeners = { open: [] as (() => void)[], close: [] as (() => void)[] };
    constructor(public url: string) {
      FakeSocket.last = this;
    }
    addOnOpenedListener(listener: () => void) {
      this.listeners.open.push(listener);
      return { remove: () => {} };
    }
    addOnClosedListener(listener: () => void) {
      this.listeners.close.push(listener);
      return { remove: () => {} };
    }
    addOnErrorListener() {
      return { remove() {} };
    }
    addOnMessageReceivedListener() {
      return { remove() {} };
    }
    async send(data: string) {
      this.sent.push(data);
    }
    close() {
      this.closed = true;
    }
    open() {
      for (const listener of this.listeners.open) listener();
    }
    drop() {
      for (const listener of this.listeners.close) listener();
    }
    perf(): { samples: PerfSample[]; dropped: number }[] {
      return this.sent.map((data) => JSON.parse(data)).filter((message) => message.type === "perf");
    }
  }
  return { FakeSocket };
});
vi.mock("nitro-networking", () => ({ WebSocket: FakeSocket }));

import { createOutletTree, sampleRuntimeMetrics, perfActive, recordPerf, resetPerf } from "flyck/kit";
import { connectDevtools, DEFAULT_DEVTOOLS_PORT } from "./client";
import {
  createPerfBuffer,
  panelSample,
  PERF_BACKLOG_CAPACITY,
  PERF_BATCH_MS,
  PERF_MAX_BATCH,
  PERF_MEMORY_INTERVAL_MS,
  summarizePerf,
} from "./perf";

const query = (durationMs: number, outcome: "ok" | "error" = "ok") =>
  ({ kind: "query", source: "js", operation: "query", outcome, durationMs, waitMs: 0 }) as const;
const sample = (input: object, id: number): PerfSample => ({ ...input, id, at: id }) as PerfSample;

function connect() {
  const tree = createOutletTree({ tabs: [{ id: "a", root: "/a" }], resolve: () => ({ outlet: "a", ancestors: [] }) });
  return connectDevtools({ windowId: "main", tree, layout: { kind: "stack", outlet: "a" } });
}

describe("perf buffer", () => {
  it("keeps the newest samples up to capacity and counts what it dropped", () => {
    const buffer = createPerfBuffer(3);
    for (let id = 1; id <= 5; id++) buffer.push(sample(query(id), id));
    expect(buffer.size).toBe(3);
    expect(buffer.takeDropped()).toBe(2);
    expect(buffer.takeDropped()).toBe(0);
    expect(buffer.take(2).map((s) => s.id)).toEqual([3, 4]);
    expect(buffer.take(10).map((s) => s.id)).toEqual([5]);
    buffer.push(sample(query(1), 6));
    buffer.clear();
    expect(buffer.size).toBe(0);
    expect(() => createPerfBuffer(0)).toThrow(RangeError);
  });
});

describe("perf summaries", () => {
  it("relays bounded package and stall labels without arbitrary metadata", () => {
    const base = { id: 1, at: 2, source: "js", note: "private" };
    const init = { ...base, kind: "package", package: "@flyck/db", phase: "connect", durationMs: 2 };
    const js = {
      ...base,
      kind: "stall",
      thread: "js",
      stalls: 2,
      maxStallMs: 80,
      longestPhase: "startup",
      longestAttribution: "nativeMainOverlap",
    };
    const main = {
      ...base,
      kind: "stall",
      source: "native",
      thread: "main",
      stalls: 1,
      maxStallMs: 60,
      schedulerDelays: 3,
    };
    const samples = [init, js, main].map(panelSample);
    for (const sample of samples) {
      expect(sample).toBeDefined();
      expect(sample).not.toHaveProperty("note");
    }
    expect(panelSample({ ...init, package: "private" })).toBeUndefined();
    expect(panelSample({ ...js, longestAttribution: "private" })).toBeUndefined();
    expect(panelSample({ ...main, stalls: -1 })).toBeUndefined();
    expect(summarizePerf(samples as PerfSample[])).toMatchObject({
      packages: { "@flyck/db connect": 2 },
      stalls: {
        js: 2,
        main: 1,
        schedulerDelays: 3,
        longestJsMs: 80,
        longestMainMs: 60,
        attribution: "startup, nativeMainOverlap",
      },
    });
  });
  it("computes nearest-rank percentiles and outcomes per measure, keeping JS and native apart", () => {
    const samples = [
      ...Array.from({ length: 20 }, (_, index) => sample(query(index + 1, index === 19 ? "error" : "ok"), index + 1)),
      sample({ kind: "render", source: "js", label: "root", phase: "update", actualMs: 40, baseMs: 40 }, 30),
      sample({ kind: "render", source: "js", label: "root", phase: "mount", actualMs: 4, baseMs: 4 }, 31),
      sample({ kind: "startup", source: "js", mark: "firstDraw", durationMs: 300 }, 32),
      sample({ kind: "startup", source: "native", mark: "processToFirstDraw", durationMs: 900 }, 33),
      sample({ kind: "memory", source: "js", metric: "jsHeap", bytes: 2048 }, 34),
      sample({ kind: "unavailable", source: "native", metric: "frameTime", reason: "noNativeProbe" }, 35),
      sample({ kind: "unavailable", source: "native", metric: "frameTime", reason: "noNativeProbe" }, 36),
      sample({ kind: "navigation", source: "js", routeId: "/a", outcome: "cancelled", durationMs: 5 }, 37),
    ];
    const summary = summarizePerf(samples, 4);
    expect(summary.query).toEqual({ count: 20, p50: 10, p95: 19, max: 20, outcomes: { ok: 19, error: 1 } });
    expect(summary.render).toMatchObject({ count: 2, slow: 1, max: 40 });
    expect(summary.navigation.outcomes).toEqual({ cancelled: 1 });
    expect(summary.network).toEqual({ count: 0, p50: 0, p95: 0, max: 0, outcomes: {} });
    expect(summary.startup).toEqual({ "js:firstDraw": 300, "native:processToFirstDraw": 900 });
    expect(summary.jsHeapBytes).toBe(2048);
    expect(summary.unavailable).toEqual(["native:frameTime (noNativeProbe)"]);
    expect(summary.dropped).toBe(4);
  });
});

// native — begin
const DISPLAY = {
  windowMs: 1000,
  intervals: 60,
  expectedIntervalMs: 16.67,
  meanIntervalMs: 17,
  maxIntervalMs: 50,
  lateIntervals: 2,
};
describe("native perf samples", () => {
  it("combines display windows weighted by interval count and keeps the latest process memory and measure", () => {
    const summary = summarizePerf([
      sample({ kind: "frames", source: "native", ...DISPLAY }, 1),
      sample(
        {
          kind: "frames",
          source: "native",
          ...DISPLAY,
          intervals: 120,
          meanIntervalMs: 8,
          maxIntervalMs: 70,
          expectedIntervalMs: 8.33,
          lateIntervals: 1,
        },
        2,
      ),
      sample({ kind: "memory", source: "js", metric: "jsHeap", bytes: 10 }, 3),
      sample({ kind: "memory", source: "native", metric: "residentSetSize", bytes: 300 }, 4),
      sample({ kind: "memory", source: "native", metric: "physFootprint", bytes: 200 }, 5),
    ]);
    expect(summary.display).toEqual({
      windows: 2,
      intervals: 180,
      expectedIntervalMs: 8.33,
      meanIntervalMs: 11,
      maxIntervalMs: 70,
      late: 3,
    });
    // JS heap and process memory stay separate measures.
    expect(summary.jsHeapBytes).toBe(10);
    expect(summary.processMemory).toEqual({ bytes: 200, measure: "physFootprint" });
    expect(summarizePerf([]).display).toBeUndefined();
    expect(summarizePerf([]).processMemory).toBeUndefined();
  });

  it("relays only numeric native fields with closed labels", () => {
    const base = { id: 1, at: 2 };
    expect(panelSample({ ...base, kind: "frames", source: "native", ...DISPLAY, note: "x" })).toEqual({
      ...base,
      kind: "frames",
      source: "native",
      intervals: 60,
      lateIntervals: 2,
      expectedIntervalMs: 16.67,
      meanIntervalMs: 17,
      maxIntervalMs: 50,
    });
    expect(
      panelSample({ ...base, kind: "memory", source: "native", metric: "physFootprint", bytes: 5, path: "/x" }),
    ).toEqual({
      ...base,
      kind: "memory",
      source: "native",
      metric: "physFootprint",
      bytes: 5,
    });
    for (const bad of [
      { kind: "frames", source: "js", ...DISPLAY },
      { kind: "frames", source: "native", ...DISPLAY, intervals: 0 },
      { kind: "frames", source: "native", ...DISPLAY, intervals: 2.5 },
      { kind: "frames", source: "native", ...DISPLAY, lateIntervals: 61 },
      { kind: "frames", source: "native", ...DISPLAY, meanIntervalMs: "17" },
      { kind: "frames", source: "native", ...DISPLAY, maxIntervalMs: Infinity },
      { kind: "frames", source: "native", ...DISPLAY, maxIntervalMs: 1 },
      { kind: "memory", source: "native", metric: "jsHeap", bytes: 5 },
      { kind: "memory", source: "js", metric: "residentSetSize", bytes: 5 },
      { kind: "memory", source: "native", metric: "pss", bytes: 5 },
      { kind: "memory", source: "native", metric: "physFootprint", bytes: -5 },
      { kind: "memory", source: "native", metric: "physFootprint", bytes: 1.5 },
    ])
      expect(panelSample({ ...base, ...bad })).toBeUndefined();
  });

  it("relays GPU windows by measure and the new unavailable reasons, and nothing else", () => {
    const base = { id: 1, at: 2 };
    const frameGpu = { kind: "gpu", source: "native", measure: "frameGpuDuration", windowMs: 1000, frames: 60 };
    expect(panelSample({ ...base, ...frameGpu, meanMs: 2, maxMs: 9, gpuMs: 4, note: "x" })).toEqual({
      ...base,
      ...frameGpu,
      meanMs: 2,
      maxMs: 9,
    });
    expect(
      panelSample({ ...base, kind: "gpu", source: "native", measure: "processGpuTime", windowMs: 1000, gpuMs: 3 }),
    ).toEqual({ ...base, kind: "gpu", source: "native", measure: "processGpuTime", windowMs: 1000, gpuMs: 3 });
    for (const [metric, reason] of [
      ["gpuTime", "osTooOld"],
      ["presentTime", "platformUnsupported"],
    ])
      expect(panelSample({ ...base, kind: "unavailable", source: "native", metric, reason })).toEqual({
        ...base,
        kind: "unavailable",
        source: "native",
        metric,
        reason,
      });
    for (const bad of [
      { ...frameGpu, source: "js", meanMs: 2, maxMs: 9 },
      { ...frameGpu, frames: 0, meanMs: 2, maxMs: 9 },
      { ...frameGpu, meanMs: 2, maxMs: 1 },
      { ...frameGpu, measure: "fps", meanMs: 2, maxMs: 9 },
      { kind: "gpu", source: "native", measure: "processGpuTime", windowMs: 1000, gpuMs: -1 },
      { kind: "gpu", source: "native", measure: "processGpuTime", gpuMs: 1 },
      { kind: "unavailable", source: "native", metric: "presentTime", reason: "unknown" },
      { kind: "unavailable", source: "native", metric: "fps", reason: "osTooOld" },
    ])
      expect(panelSample({ ...base, ...bad })).toBeUndefined();
  });

  it("summarizes GPU time apart from display callbacks, weighting frames and summing process time", () => {
    const frameGpu = { kind: "gpu", source: "native", measure: "frameGpuDuration" } as const;
    const frames = summarizePerf([
      sample({ ...frameGpu, windowMs: 1000, frames: 30, meanMs: 2, maxMs: 5 }, 1),
      sample({ ...frameGpu, windowMs: 1000, frames: 10, meanMs: 6, maxMs: 12 }, 2),
      sample({ kind: "frames", source: "native", ...DISPLAY }, 3),
    ]);
    expect(frames.gpu).toEqual({ measure: "frameGpuDuration", windows: 2, frames: 40, meanMs: 3, maxMs: 12 });
    expect(frames.display).toMatchObject({ windows: 1 });
    const process = { kind: "gpu", source: "native", measure: "processGpuTime" } as const;
    expect(
      summarizePerf([
        sample({ ...process, windowMs: 1000, gpuMs: 4 }, 1),
        sample({ ...process, windowMs: 1500, gpuMs: 6 }, 2),
      ]).gpu,
    ).toEqual({ measure: "processGpuTime", windows: 2, windowMs: 2500, gpuMs: 10 });
    expect(summarizePerf([]).gpu).toBeUndefined();
  });
});
// native — end

describe("devtools perf stream", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("__DEV__", true);
    vi.stubGlobal("__FLYCK_DEVTOOLS_PORT__", DEFAULT_DEVTOOLS_PORT);
    resetPerf();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    resetPerf();
    FakeSocket.last = undefined;
  });

  it("batches samples, reports unavailable native metrics, and stops everything on dispose", async () => {
    const originalFetch = vi.fn(async () => ({ ok: true, status: 200 }));
    vi.stubGlobal("fetch", originalFetch);
    const devtools = connect();
    const socket = FakeSocket.last!;
    expect(perfActive()).toBe(true);
    expect(globalThis.fetch).not.toBe(originalFetch);
    socket.open();
    const unavailable = socket
      .perf()
      .flatMap((message) => message.samples)
      .filter((s) => s.kind === "unavailable");
    expect(
      unavailable
        .map((s) => s.kind === "unavailable" && `${s.source}:${s.metric}`)
        .sort((a, b) => String(a).localeCompare(String(b))),
    ).toEqual([
      "js:jsHeap",
      "native:frameTime",
      "native:gpuTime",
      "native:mainThreadStall",
      "native:presentTime",
      "native:processMemory",
    ]);

    recordPerf(query(1));
    recordPerf(query(2));
    await globalThis.fetch("https://api.example.com/private?token=1");
    const before = socket.perf().length;
    await vi.advanceTimersByTimeAsync(PERF_BATCH_MS);
    const batches = socket.perf().slice(before);
    expect(batches).toHaveLength(1);
    expect(batches[0]!.samples.map((s) => s.kind)).toEqual(["query", "query", "network"]);
    expect(JSON.stringify(socket.sent)).not.toContain("example.com");

    devtools.dispose();
    devtools.dispose();
    expect(perfActive()).toBe(false);
    expect(globalThis.fetch).toBe(originalFetch);
    const count = socket.sent.length;
    recordPerf(query(3));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(socket.sent).toHaveLength(count);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps a bounded backlog while disconnected and reports what it dropped on reconnect", async () => {
    const devtools = connect();
    const first = FakeSocket.last!;
    first.open();
    first.drop();
    const extra = 10;
    for (let index = 0; index < PERF_BACKLOG_CAPACITY + extra; index++) recordPerf(query(index));
    await vi.advanceTimersByTimeAsync(2000);
    const second = FakeSocket.last!;
    expect(second).not.toBe(first);
    second.open();
    const batches = second.perf();
    expect(batches.every((batch) => batch.samples.length <= PERF_MAX_BATCH)).toBe(true);
    const received = batches.flatMap((batch) => batch.samples);
    expect(received).toHaveLength(PERF_BACKLOG_CAPACITY);
    expect(batches.reduce((sum, batch) => sum + batch.dropped, 0)).toBe(extra);
    // The newest samples survive.
    expect(received.at(-1)).toMatchObject({ kind: "query", durationMs: PERF_BACKLOG_CAPACITY + extra - 1 });
    devtools.dispose();
  });

  it("samples the JS heap periodically without repeating unavailable metrics", async () => {
    vi.stubGlobal("HermesInternal", { getInstrumentedStats: () => ({ js_heapSize: 4096 }) });
    const devtools = connect();
    const socket = FakeSocket.last!;
    socket.open();
    await vi.advanceTimersByTimeAsync(10_000 + PERF_BATCH_MS);
    const kinds = socket.perf().flatMap((message) => message.samples.map((s) => s.kind));
    expect(kinds.filter((kind) => kind === "memory")).toHaveLength(3);
    // Process memory, display callbacks, main-thread stalls, GPU and presentation time, once each.
    expect(kinds.filter((kind) => kind === "unavailable")).toHaveLength(5);
    devtools.dispose();
  });

  // native — begin
  it("streams native display windows and process memory, then stops the native probe on dispose", async () => {
    let report: ((window: unknown) => void) | undefined;
    const stopDisplay = vi.fn();
    sampleRuntimeMetrics.installNativePerfProbe(() => ({
      observeDisplayCallbacks: (_windowMs, next) => {
        report = next;
        return stopDisplay;
      },
      processMemory: () => ({ bytes: 1_000_000, measure: "residentSetSize" }),
    }));
    const devtools = connect();
    const socket = FakeSocket.last!;
    socket.open();
    report!(DISPLAY);
    await vi.advanceTimersByTimeAsync(PERF_MEMORY_INTERVAL_MS + PERF_BATCH_MS);
    const received = socket.perf().flatMap((message) => message.samples);
    expect(received.filter((s) => s.kind === "frames")).toEqual([
      expect.objectContaining({ source: "native", ...DISPLAY }),
    ]);
    expect(received.filter((s) => s.kind === "memory" && s.source === "native")).toHaveLength(2);
    // Measured natively: neither frame time nor process memory is reported missing. This probe has
    // no GPU source or main-thread watchdog, and no platform reports presentation.
    expect(
      received.flatMap((s) => (s.kind === "unavailable" && s.source === "native" ? [`${s.metric} (${s.reason})`] : [])),
    ).toEqual([
      "gpuTime (unsupportedRuntime)",
      "presentTime (platformUnsupported)",
      "mainThreadStall (unsupportedRuntime)",
    ]);
    expect(stopDisplay).not.toHaveBeenCalled();
    devtools.dispose();
    expect(stopDisplay).toHaveBeenCalledTimes(1);
    const count = socket.sent.length;
    report!(DISPLAY);
    await vi.advanceTimersByTimeAsync(PERF_MEMORY_INTERVAL_MS * 2);
    expect(socket.sent).toHaveLength(count);
    expect(vi.getTimerCount()).toBe(0);
  });
  // native — end
});
