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

import { createOutletTree, perfActive, recordPerf, resetPerf } from "flyck/kit";
import { connectDevtools, DEFAULT_DEVTOOLS_PORT } from "./client";
import { createPerfBuffer, PERF_BACKLOG_CAPACITY, PERF_BATCH_MS, PERF_MAX_BATCH, summarizePerf } from "./perf";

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
    ).toEqual(["js:jsHeap", "native:frameTime", "native:processMemory"]);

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
    expect(kinds.filter((kind) => kind === "unavailable")).toHaveLength(2);
    devtools.dispose();
  });
});
