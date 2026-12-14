import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  beginColdStart,
  installNativePerfProbe,
  observePerf,
  perfEarlyDropped,
  profileNavigations,
  recordPackageRegistration,
  resetPerf,
  sampleRuntimeMetrics,
  sanitizePerf,
  timePackageInit,
  PERF_COLD_START_MAX_MS,
  PERF_COLD_START_SETTLE_MS,
  PERF_DISPLAY_WINDOW_MS,
  PERF_EARLY_MAX,
  PERF_STALL_PROBE_MS,
  type NativePerfProbe,
  type PerfSample,
} from "./perf";
import { createExtensionRegistry } from "../extensions/registry";
import { startupMark } from "../router/instrumentation";

const T0 = 1_700_000_000_000;

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  vi.stubGlobal("__DEV__", true);
  resetPerf();
});
afterEach(() => {
  resetPerf();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function collect() {
  const samples: PerfSample[] = [];
  const stop = observePerf((sample) => samples.push(sample));
  return { samples, stop };
}
const jsStalls = (samples: PerfSample[]) => samples.filter((s) => s.kind === "stall" && s.source === "js");
const nativeStalls = (samples: PerfSample[]) => samples.filter((s) => s.kind === "stall" && s.source === "native");

/** Keeps the JS thread from running timers for `ms`, then lets the detector's next timer run. */
function blockJs(ms: number) {
  vi.setSystemTime(Date.now() + ms);
  vi.advanceTimersByTime(PERF_STALL_PROBE_MS);
}

/** A probe whose main thread watchdog windows are delivered by hand. */
function fakeWatchdog() {
  const watchdog = {
    observing: 0,
    stops: 0,
    report: undefined as ((window: unknown) => void) | undefined,
  };
  const probe: NativePerfProbe = {
    observeDisplayCallbacks: () => () => {},
    processMemory: () => undefined,
    observeMainThread(_windowMs, report) {
      watchdog.observing++;
      watchdog.report = report;
      let stopped = false;
      return () => {
        if (stopped) return;
        stopped = true;
        watchdog.observing--;
        watchdog.stops++;
      };
    },
  };
  return { watchdog, load: () => probe };
}
type Episode = { kind: "mainThread" | "scheduler"; startMs: number; endMs: number };
function nativeWindow(startMs: number, endMs: number, episodes: Episode[] = [], extra: object = {}) {
  const spans = (kind: Episode["kind"]) => episodes.filter((e) => e.kind === kind).map((e) => e.endMs - e.startMs);
  const main = spans("mainThread");
  const scheduler = spans("scheduler");
  return {
    startMs,
    endMs,
    probes: 20,
    probeIntervalMs: 50,
    thresholdMs: 50,
    stalls: main.length,
    maxStallMs: Math.max(0, ...main),
    totalStallMs: main.reduce((a, b) => a + b, 0),
    schedulerDelays: scheduler.length,
    maxSchedulerDelayMs: Math.max(0, ...scheduler),
    episodes,
    ...extra,
  };
}

describe("package initialization timing", () => {
  it("times registration, bootstrap and connect with closed labels, in startup order", () => {
    const registry = createExtensionRegistry();
    vi.advanceTimersByTime(5);
    registry.define({ name: "@flyck/auth", connect: () => undefined });
    vi.advanceTimersByTime(7);
    // A third-party extension's name is never relayed.
    registry.define({ name: "acme-secret-extension" });
    startupMark("bundleLoad");
    expect(timePackageInit("@flyck/auth", "bootstrap", () => 42)).toBe(42);
    registry.connect({} as never, {});
    startupMark("firstDraw");

    // An inspector that connects later gets the cold start record and startup marks in order.
    const { samples, stop } = collect();
    expect(
      samples.map((s) =>
        s.kind === "package" ? `${s.package} ${s.phase}` : s.kind === "startup" ? `mark ${s.mark}` : s.kind,
      ),
    ).toEqual([
      "@flyck/auth register",
      "(other) register",
      "mark bundleLoad",
      "@flyck/auth bootstrap",
      "@flyck/auth connect",
      "mark firstDraw",
    ]);
    const [auth, other] = samples;
    expect(auth).toMatchObject({ phase: "register", sincePreviousMs: (auth as { atMs: number }).atMs });
    expect(other).toMatchObject({ phase: "register" });
    expect((other as { sincePreviousMs: number }).sincePreviousMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(samples)).not.toContain("acme");
    stop();
  });

  it("records a hook that throws and rethrows its error", () => {
    const { samples, stop } = collect();
    expect(() =>
      timePackageInit("@flyck/db", "connect", () => {
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(samples).toContainEqual(
      expect.objectContaining({ kind: "package", package: "@flyck/db", phase: "connect" }),
    );
    stop();
  });

  it("rejects malformed package samples", () => {
    for (const bad of [
      { kind: "package", source: "native", package: "@flyck/db", phase: "connect", durationMs: 1 },
      { kind: "package", source: "js", package: "@flyck/db", phase: "load", durationMs: 1 },
      { kind: "package", source: "js", package: "@flyck/db", phase: "register", atMs: -1, sincePreviousMs: 0 },
      { kind: "package", source: "js", package: "@flyck/db", phase: "connect", durationMs: Number.NaN },
    ])
      expect(sanitizePerf(bad)).toBeUndefined();
    expect(
      sanitizePerf({ kind: "package", source: "js", package: "/Users/me/app", phase: "bootstrap", durationMs: 1 }),
    ).toMatchObject({ package: "(other)" });
  });
});

describe("cold start", () => {
  it("detects stalls before anyone observes, keeps them, and stops after the first draw", () => {
    beginColdStart();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    blockJs(300);
    vi.advanceTimersByTime(PERF_DISPLAY_WINDOW_MS);
    startupMark("firstDraw");
    vi.advanceTimersByTime(PERF_COLD_START_SETTLE_MS);
    // Closed with nobody observing: no recurring work is left.
    expect(vi.getTimerCount()).toBe(0);

    const { samples, stop } = collect();
    const [stall] = jsStalls(samples);
    // Without a native probe nothing native is implicated.
    expect(stall).toMatchObject({
      stalls: 1,
      maxStallMs: 300,
      nativeUnobserved: 1,
      longestAttribution: "nativeUnobserved",
      longestPhase: "startup",
    });
    expect(samples).toContainEqual(
      expect.objectContaining({ kind: "unavailable", metric: "mainThreadStall", reason: "noNativeProbe" }),
    );
    // Observing restarts detection; the last observer stops it again.
    expect(vi.getTimerCount()).toBe(1);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("replays a stall in the last partial window even without a live observer", () => {
    beginColdStart();
    vi.advanceTimersByTime(400);
    startupMark("firstDraw");
    vi.advanceTimersByTime(PERF_COLD_START_SETTLE_MS - 200);
    blockJs(100);
    vi.advanceTimersByTime(200);
    expect(vi.getTimerCount()).toBe(0);
    const { samples, stop } = collect();
    expect(jsStalls(samples)).toEqual([expect.objectContaining({ maxStallMs: 100 })]);
    stop();
  });

  it("closes at the cap without a first draw, and opens once", () => {
    beginColdStart();
    vi.advanceTimersByTime(PERF_COLD_START_MAX_MS);
    expect(vi.getTimerCount()).toBe(0);
    beginColdStart();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps at most PERF_EARLY_MAX cold start samples and counts the rest", () => {
    for (let index = 0; index < PERF_EARLY_MAX + 6; index++) recordPackageRegistration("@flyck/ui");
    const { samples, stop } = collect();
    expect(samples.filter((s) => s.kind === "package")).toHaveLength(PERF_EARLY_MAX);
    expect(perfEarlyDropped()).toBe(6);
    // The earliest evidence is what is kept.
    expect(samples[0]).toMatchObject({ kind: "package", phase: "register" });
    stop();
  });

  it("does nothing in release builds", () => {
    vi.stubGlobal("__DEV__", false);
    beginColdStart();
    recordPackageRegistration("@flyck/ui");
    expect(timePackageInit("@flyck/ui", "connect", () => "ran")).toBe("ran");
    const registry = createExtensionRegistry();
    registry.define({ name: "@flyck/db" });
    expect(vi.getTimerCount()).toBe(0);
    vi.stubGlobal("__DEV__", true);
    const { samples, stop } = collect();
    expect(samples).toEqual([]);
    stop();
  });
});

describe("stall attribution", () => {
  it("implicates the main thread only for an episode the native watchdog timed during the stall", () => {
    const { watchdog, load } = fakeWatchdog();
    installNativePerfProbe(load);
    const { samples, stop } = collect();
    expect(watchdog.observing).toBe(1);
    blockJs(200);
    vi.advanceTimersByTime(PERF_DISPLAY_WINDOW_MS);
    // Waiting for native coverage of the window.
    expect(jsStalls(samples)).toEqual([]);
    watchdog.report!(nativeWindow(T0, T0 + 2000, [{ kind: "mainThread", startMs: T0 + 100, endMs: T0 + 220 }]));
    expect(jsStalls(samples)).toEqual([
      expect.objectContaining({
        stalls: 1,
        maxStallMs: 200,
        totalStallMs: 200,
        nativeMainOverlap: 1,
        longestAttribution: "nativeMainOverlap",
      }),
    ]);
    expect(nativeStalls(samples)).toEqual([
      expect.objectContaining({ thread: "main", stalls: 1, maxStallMs: 120, schedulerDelays: 0 }),
    ]);
    stop();
  });

  it("does not implicate native work when the watchdog saw none, however late its window reaches JS", () => {
    const { watchdog, load } = fakeWatchdog();
    installNativePerfProbe(load);
    const { samples, stop } = collect();
    blockJs(400);
    vi.advanceTimersByTime(PERF_DISPLAY_WINDOW_MS + 1500);
    // A native episode outside the stall, delivered late, still does not overlap it.
    watchdog.report!(nativeWindow(T0, T0 + 3000, [{ kind: "mainThread", startMs: T0 + 900, endMs: T0 + 1000 }]));
    expect(jsStalls(samples)).toEqual([
      expect.objectContaining({ noNativeStall: 1, nativeMainOverlap: 0, longestAttribution: "noNativeStall" }),
    ]);
    // Quiet native windows extend coverage but are not streamed.
    watchdog.report!(nativeWindow(T0 + 3000, T0 + 4000));
    expect(nativeStalls(samples)).toHaveLength(1);
    stop();
  });

  it("separates scheduler delays, coverage gaps, dropped episodes and missing coverage", () => {
    const { watchdog, load } = fakeWatchdog();
    installNativePerfProbe(load);
    const { samples, stop } = collect();
    // Scheduler: the watchdog's own thread ran late during the stall.
    blockJs(200);
    vi.advanceTimersByTime(PERF_DISPLAY_WINDOW_MS);
    const t1 = Date.now();
    watchdog.report!(nativeWindow(T0, t1, [{ kind: "scheduler", startMs: T0 + 60, endMs: T0 + 200 }]));
    // Gap: native coverage starts after the stall began.
    blockJs(200);
    vi.advanceTimersByTime(PERF_DISPLAY_WINDOW_MS);
    const t2 = Date.now();
    watchdog.report!(nativeWindow(t1 + PERF_STALL_PROBE_MS + 1, t2));
    // Truncated: the platform counted more episodes than it kept.
    blockJs(200);
    vi.advanceTimersByTime(PERF_DISPLAY_WINDOW_MS);
    const t3 = Date.now();
    watchdog.report!(nativeWindow(t2, t3, [], { stalls: 9 }));
    // Missing: no native window arrives at all.
    blockJs(200);
    vi.advanceTimersByTime(PERF_DISPLAY_WINDOW_MS);
    expect(jsStalls(samples)).toHaveLength(3);
    vi.advanceTimersByTime(3 * PERF_DISPLAY_WINDOW_MS);
    expect(jsStalls(samples).map((s) => s.kind === "stall" && s.source === "js" && s.longestAttribution)).toEqual([
      "nativeSchedulerOverlap",
      "nativeUnobserved",
      "nativeUnobserved",
      "nativeUnobserved",
    ]);
    stop();
  });

  it("labels the phase a stall was detected in", () => {
    const { samples, stop } = collect();
    startupMark("firstDraw");
    const router = {
      state: { matches: [] as { routeId: string; status: string }[] },
      listeners: {} as Record<string, (event: unknown) => void>,
      subscribe(event: string, listener: (event: unknown) => void) {
        router.listeners[event] = listener;
        return () => {};
      },
    };
    const stopNavigations = profileNavigations(router as never);
    blockJs(100);
    router.listeners.onBeforeNavigate!({ toLocation: {} });
    blockJs(100);
    router.listeners.onResolved!({});
    vi.advanceTimersByTime(PERF_DISPLAY_WINDOW_MS);
    expect(jsStalls(samples)).toEqual([expect.objectContaining({ stalls: 2, nativeUnobserved: 2 })]);
    blockJs(300);
    vi.advanceTimersByTime(PERF_DISPLAY_WINDOW_MS);
    expect(jsStalls(samples).at(-1)).toMatchObject({ longestPhase: "steady" });
    stopNavigations();
    stop();
    resetPerf();
    const navigating = collect();
    startupMark("firstDraw");
    profileNavigations(router as never);
    router.listeners.onBeforeNavigate!({ toLocation: {} });
    blockJs(150);
    vi.advanceTimersByTime(PERF_DISPLAY_WINDOW_MS);
    expect(jsStalls(navigating.samples)).toEqual([expect.objectContaining({ longestPhase: "navigation" })]);
    navigating.stop();
  });

  it("ignores malformed native windows and stops the watchdog with the last observer", () => {
    const { watchdog, load } = fakeWatchdog();
    installNativePerfProbe(load);
    const first = collect();
    const second = collect();
    expect(watchdog.observing).toBe(1);
    for (const bad of [
      null,
      "busy",
      nativeWindow(T0 + 10, T0),
      { ...nativeWindow(T0, T0 + 1000), episodes: "x" },
      { ...nativeWindow(T0, T0 + 1000), stalls: -1 },
    ])
      watchdog.report!(bad);
    blockJs(200);
    vi.advanceTimersByTime(PERF_DISPLAY_WINDOW_MS);
    expect(jsStalls(first.samples)).toEqual([]);
    first.stop();
    expect(watchdog.observing).toBe(1);
    const report = watchdog.report!;
    second.stop();
    // Nothing implicated native work: the malformed windows left no coverage.
    expect(jsStalls(second.samples)).toEqual([]);
    expect([watchdog.observing, watchdog.stops, vi.getTimerCount()]).toEqual([0, 1, 0]);
    // A window already in flight is dropped.
    const late = collect();
    late.stop();
    report(nativeWindow(T0, T0 + 5000, [{ kind: "mainThread", startMs: T0, endMs: T0 + 100 }]));
    expect(nativeStalls(late.samples)).toEqual([]);
  });

  it("reports why the watchdog is missing, and runs it for an installed probe", () => {
    const { samples, stop } = collect();
    sampleRuntimeMetrics(undefined);
    expect(samples).toContainEqual(
      expect.objectContaining({ kind: "unavailable", metric: "mainThreadStall", reason: "noNativeProbe" }),
    );
    expect(samples).not.toContainEqual(expect.objectContaining({ metric: "jsStall" }));
    const { watchdog, load } = fakeWatchdog();
    installNativePerfProbe(load);
    expect(watchdog.observing).toBe(1);
    const after = collect();
    sampleRuntimeMetrics(undefined);
    expect(after.samples).not.toContainEqual(expect.objectContaining({ metric: "mainThreadStall" }));
    after.stop();
    stop();
  });

  it("rejects stall samples whose attribution does not add up", () => {
    const js = {
      kind: "stall",
      source: "js",
      thread: "js",
      windowMs: 1000,
      thresholdMs: 50,
      stalls: 2,
      maxStallMs: 120,
      totalStallMs: 200,
      nativeMainOverlap: 1,
      nativeSchedulerOverlap: 0,
      noNativeStall: 1,
      nativeUnobserved: 0,
      longestAttribution: "nativeMainOverlap",
      longestPhase: "steady",
    };
    expect(sanitizePerf(js)).toMatchObject({ stalls: 2 });
    expect(sanitizePerf({ ...js, noNativeStall: 0 })).toBeUndefined();
    expect(sanitizePerf({ ...js, longestAttribution: "gc" })).toBeUndefined();
    expect(sanitizePerf({ ...js, totalStallMs: 100 })).toBeUndefined();
    expect(sanitizePerf({ ...js, thread: "main" })).toBeUndefined();
    expect(
      sanitizePerf({ ...js, source: "native", thread: "main", probes: 1, schedulerDelays: 0, maxSchedulerDelayMs: 0 }),
    ).toMatchObject({ source: "native", stalls: 2 });
  });
});
