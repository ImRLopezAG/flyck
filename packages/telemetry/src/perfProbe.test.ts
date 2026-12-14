import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { PerfSample } from "flyck/kit";

// index.ts installs the native probe when it is evaluated, so development mode is set before the import.
vi.hoisted(() => {
  (globalThis as { __DEV__?: boolean }).__DEV__ = true;
});
vi.mock("./connect", () => ({ connectTelemetry: () => ({ dispose() {} }) }));
// nitro-mmkv loads the real nitro-core; telemetry storage is not exercised here.
vi.mock("nitro-mmkv", () => ({ MMKV: class {} }));

import { NitroModules } from "nitro-core";
import { observePerf, sampleRuntimeMetrics } from "flyck/kit";
import { createPerfProbe } from "./native";
import type {
  DisplayCallbackWindow,
  GpuSupport,
  GpuWindow,
  MainThreadWindow,
  ProcessMemory,
} from "./specs/RouterTelemetry.nitro";
import "./index";

afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(() => {
  delete (globalThis as { __DEV__?: boolean }).__DEV__;
});

/** A RouterTelemetry stand-in with the profiling methods; windows are delivered by hand. */
function fakeHybrid(
  memory: ProcessMemory | undefined,
  gpu: GpuSupport = { status: "osTooOld", measure: "frameGpuDuration" },
  watchdog = false,
) {
  const hybrid = {
    reports: [] as ((window: DisplayCallbackWindow) => void)[],
    observeDisplayCallbacks: vi.fn((_windowMs: number, report: (window: DisplayCallbackWindow) => void) => {
      hybrid.reports.push(report);
    }),
    stopDisplayCallbacks: vi.fn(),
    processMemory: vi.fn(() => memory),
    gpuReports: [] as ((window: GpuWindow) => void)[],
    gpuSupport: vi.fn(() => gpu),
    observeGpu: vi.fn((_windowMs: number, report: (window: GpuWindow) => void) => {
      hybrid.gpuReports.push(report);
    }),
    stopGpu: vi.fn(),
    mainThreadReports: [] as ((window: MainThreadWindow) => void)[],
    ...(watchdog
      ? {
          observeMainThread: vi.fn((_windowMs: number, report: (window: MainThreadWindow) => void) => {
            hybrid.mainThreadReports.push(report);
          }),
          stopMainThread: vi.fn(),
        }
      : {}),
  };
  vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(
    class {
      constructor() {
        return hybrid;
      }
    } as never,
  );
  return hybrid;
}
const WINDOW: DisplayCallbackWindow = {
  windowMs: 1000.4,
  intervals: 120,
  expectedIntervalMs: 8.33,
  meanIntervalMs: 8.34,
  maxIntervalMs: 33.4,
  lateIntervals: 2,
};

describe("telemetry's development performance probe", () => {
  it("is missing without the native module", () => {
    expect(createPerfProbe()).toBeUndefined();
  });

  it("streams native display windows and process memory while observed, then releases the native callback", () => {
    const hybrid = fakeHybrid({ bytes: 200_000_000, measure: "physFootprint" });
    // Installed at import, loaded lazily: nothing touches the native module until someone observes.
    expect(hybrid.observeDisplayCallbacks).not.toHaveBeenCalled();

    const samples: PerfSample[] = [];
    const stop = observePerf((sample) => samples.push(sample));
    expect(hybrid.observeDisplayCallbacks).toHaveBeenCalledTimes(1);
    expect(hybrid.observeDisplayCallbacks.mock.calls[0]![0]).toBe(1000);

    hybrid.reports[0]!(WINDOW);
    sampleRuntimeMetrics(undefined, false);
    expect(samples).toEqual([
      expect.objectContaining({ kind: "frames", source: "native", ...WINDOW }),
      expect.objectContaining({ kind: "memory", source: "native", metric: "physFootprint", bytes: 200_000_000 }),
    ]);

    stop();
    expect(hybrid.stopDisplayCallbacks).toHaveBeenCalledTimes(1);
    // Native stops asynchronously; a window it had already queued is dropped.
    const after: PerfSample[] = [];
    const stopAfter = observePerf((sample) => after.push(sample));
    hybrid.reports[0]!(WINDOW);
    expect(after.filter((sample) => sample.kind === "frames")).toEqual([]);
    // The restarted observer's own callback still reports.
    hybrid.reports[1]!(WINDOW);
    expect(after.filter((sample) => sample.kind === "frames")).toHaveLength(1);
    stopAfter();
    expect(hybrid.stopDisplayCallbacks).toHaveBeenCalledTimes(2);
  });

  it("guards each observation with its own token", () => {
    const hybrid = fakeHybrid(undefined);
    const probe = createPerfProbe()!;
    const first: unknown[] = [];
    const stopFirst = probe.observeDisplayCallbacks(1000, (window) => first.push(window));
    const second: unknown[] = [];
    const stopSecond = probe.observeDisplayCallbacks(1000, (window) => second.push(window));
    hybrid.reports[0]!(WINDOW);
    hybrid.reports[1]!(WINDOW);
    expect([first.length, second.length]).toEqual([0, 1]);
    // The superseded stop must not stop the newer observation.
    stopFirst();
    expect(hybrid.stopDisplayCallbacks).not.toHaveBeenCalled();
    stopSecond();
    stopSecond();
    expect(hybrid.stopDisplayCallbacks).toHaveBeenCalledTimes(1);
    expect(probe.processMemory()).toBeUndefined();
  });
});

const FRAME_GPU: GpuWindow = {
  measure: "frameGpuDuration",
  windowMs: 1000.2,
  frames: 40,
  gpuMs: 60,
  maxFrameGpuMs: 4.5,
};

describe("telemetry's development GPU probe", () => {
  // The stream loads a probe once per install; reinstall so each test reads its own native stand-in.
  beforeEach(() => {
    sampleRuntimeMetrics.installNativePerfProbe(createPerfProbe);
  });

  it("streams GPU windows apart from display callbacks while supported and observed, then stops", () => {
    const hybrid = fakeHybrid(undefined, { status: "supported", measure: "frameGpuDuration" });
    const samples: PerfSample[] = [];
    const stop = observePerf((sample) => samples.push(sample));
    expect(hybrid.observeGpu).toHaveBeenCalledTimes(1);
    expect(hybrid.observeGpu.mock.calls[0]![0]).toBe(1000);
    hybrid.gpuReports[0]!(FRAME_GPU);
    hybrid.reports[0]!(WINDOW);
    expect(samples.filter((s) => s.kind === "gpu" || s.kind === "frames")).toEqual([
      expect.objectContaining({ kind: "gpu", measure: "frameGpuDuration", frames: 40, meanMs: 1.5, maxMs: 4.5 }),
      expect.objectContaining({ kind: "frames", ...WINDOW }),
    ]);
    stop();
    expect(hybrid.stopGpu).toHaveBeenCalledTimes(1);
    // A queued window from the stopped observation is dropped.
    const after: PerfSample[] = [];
    const stopAfter = observePerf((sample) => after.push(sample));
    hybrid.gpuReports[0]!(FRAME_GPU);
    expect(after.filter((s) => s.kind === "gpu")).toEqual([]);
    stopAfter();
  });

  it("never starts GPU sampling the device cannot back, and reports why", () => {
    const hybrid = fakeHybrid(undefined, { status: "osTooOld", measure: "frameGpuDuration" });
    const samples: PerfSample[] = [];
    const stop = observePerf((sample) => samples.push(sample));
    sampleRuntimeMetrics(undefined);
    expect(hybrid.observeGpu).not.toHaveBeenCalled();
    expect(samples).toContainEqual(
      expect.objectContaining({ kind: "unavailable", metric: "gpuTime", reason: "osTooOld" }),
    );
    expect(samples).toContainEqual(
      expect.objectContaining({ kind: "unavailable", metric: "presentTime", reason: "platformUnsupported" }),
    );
    stop();
    expect(hybrid.stopGpu).not.toHaveBeenCalled();
  });

  it("guards each GPU observation with its own token", () => {
    const hybrid = fakeHybrid(undefined, { status: "supported", measure: "processGpuTime" });
    const probe = createPerfProbe()!;
    expect(probe.gpuSupport!()).toEqual({ status: "supported", measure: "processGpuTime" });
    const first: unknown[] = [];
    const stopFirst = probe.observeGpu!(1000, (window) => first.push(window));
    const second: unknown[] = [];
    const stopSecond = probe.observeGpu!(1000, (window) => second.push(window));
    hybrid.gpuReports[0]!(FRAME_GPU);
    hybrid.gpuReports[1]!(FRAME_GPU);
    expect([first.length, second.length]).toEqual([0, 1]);
    stopFirst();
    expect(hybrid.stopGpu).not.toHaveBeenCalled();
    stopSecond();
    stopSecond();
    expect(hybrid.stopGpu).toHaveBeenCalledTimes(1);
  });
});

// How flyck attributes these windows is tested in flyck itself; this package's tests run against
// flyck's built output.
describe("telemetry's main thread watchdog", () => {
  it("is omitted for a native module built before the watchdog existed", () => {
    fakeHybrid(undefined);
    expect(createPerfProbe()).not.toHaveProperty("observeMainThread");
  });

  const quiet: MainThreadWindow = {
    startMs: 0,
    endMs: 1000,
    probes: 20,
    probeIntervalMs: 50,
    thresholdMs: 50,
    stalls: 0,
    maxStallMs: 0,
    totalStallMs: 0,
    schedulerDelays: 0,
    maxSchedulerDelayMs: 0,
    episodes: [],
  };

  it("relays native delays through the installed probe and drops callbacks after detach", () => {
    const hybrid = fakeHybrid(undefined, undefined, true);
    const uninstall = sampleRuntimeMetrics.installNativePerfProbe(createPerfProbe);
    const samples: PerfSample[] = [];
    const stop = observePerf((sample) => samples.push(sample));
    const report = hybrid.mainThreadReports[0]!;
    const delayed: MainThreadWindow = {
      ...quiet,
      stalls: 1,
      maxStallMs: 120,
      totalStallMs: 120,
      episodes: [{ kind: "mainThread", startMs: 100, endMs: 220 }],
    };
    report(quiet);
    report(delayed);
    stop();
    report(delayed);
    uninstall();
    expect(samples.filter((sample) => sample.kind === "stall")).toEqual([
      expect.objectContaining({ source: "native", thread: "main", maxStallMs: 120 }),
    ]);
    expect(hybrid.stopMainThread).toHaveBeenCalledTimes(1);
  });

  it("guards each watchdog observation with its own token", () => {
    const hybrid = fakeHybrid(undefined, undefined, true);
    const probe = createPerfProbe()!;
    const first: unknown[] = [];
    const stopFirst = probe.observeMainThread!(1000, (window) => first.push(window));
    const second: unknown[] = [];
    const stopSecond = probe.observeMainThread!(1000, (window) => second.push(window));
    hybrid.mainThreadReports[0]!(quiet);
    hybrid.mainThreadReports[1]!(quiet);
    expect([first.length, second.length]).toEqual([0, 1]);
    stopFirst();
    expect(hybrid.stopMainThread).not.toHaveBeenCalled();
    stopSecond();
    stopSecond();
    expect(hybrid.stopMainThread).toHaveBeenCalledTimes(1);
  });
});

describe("native bridge consistency", () => {
  const read = (path: string) => readFileSync(join(import.meta.dirname, path), "utf8");
  const swift = read("../ios/HybridRouterTelemetry.swift");
  const kotlin = read("../android/src/main/java/com/margelo/nitro/flyck_telemetry/HybridRouterTelemetry.kt");
  const swiftSpec = read("../nitrogen/generated/apple/swift/HybridRouterTelemetrySpec.swift");
  const kotlinSpec = read(
    "../nitrogen/generated/android/kotlin/com/margelo/nitro/flyck_telemetry/HybridRouterTelemetrySpec.kt",
  );

  it("implements every generated profiling method on both platforms", () => {
    for (const method of [
      "observeDisplayCallbacks",
      "stopDisplayCallbacks",
      "processMemory",
      "gpuSupport",
      "observeGpu",
      "stopGpu",
      "observeMainThread",
      "stopMainThread",
    ]) {
      expect(swiftSpec).toContain(`func ${method}(`);
      expect(kotlinSpec).toContain(`abstract fun ${method}(`);
      expect(swift).toContain(`func ${method}(`);
      expect(kotlin).toContain(`override fun ${method}(`);
    }
  });

  it("clamps the window, uses the same late threshold and the measure each platform documents", () => {
    expect(swift).toMatch(/min\(10_000, max\(250,/);
    expect(kotlin).toContain("coerceIn(250.0, 10_000.0)");
    expect(swift).toContain("expected * 1.5");
    expect(kotlin).toContain("expectedNanos * 1.5");
    expect(swift).toContain("measure: .physfootprint");
    expect(kotlin).toContain("ProcessMemoryMeasure.RESIDENTSETSIZE");
    // Both stop their display source when the observation or runtime ends.
    expect(swift).toContain("link?.invalidate()");
    expect(kotlin).toContain("removeFrameCallback(this)");
    expect(kotlin).toContain("RuntimeListeners.add");
  });

  it("reports the GPU measure each platform can back and releases its source", () => {
    // Android: per-frame GPU time from FrameMetrics, which has it from Android 12.
    expect(kotlin).toContain("FrameMetrics.GPU_DURATION");
    expect(kotlin).toContain("Build.VERSION_CODES.S");
    expect(kotlin).toContain("GpuSupportStatus.OSTOOOLD");
    expect(kotlin).toContain("GpuMeasure.FRAMEGPUDURATION");
    expect(kotlin).toContain("removeOnFrameMetricsAvailableListener(listener)");
    expect(kotlin).toContain("thread.quitSafely()");
    expect(read("../android/src/main/java/com/margelo/nitro/flyck_telemetry/TelemetryActivityListener.kt")).toContain(
      "attachGpu(activity.window)",
    );
    expect(read("../android/src/main/java/com/margelo/nitro/flyck_telemetry/TelemetryActivityListener.kt")).toContain(
      "detachGpu(activity.window)",
    );
    expect(swift).not.toContain("Self.read() ?? 0");
    // iOS: process GPU time from the kernel, unsupported on the simulator.
    expect(swift).toContain("TASK_POWER_INFO_V2");
    expect(swift).toContain("task_gpu_utilisation");
    expect(swift).toContain("measure: .processgputime");
    expect(swift).toContain("targetEnvironment(simulator)");
    expect(swift).toContain("timer.cancel()");
    // Both clamp the window like display callbacks; neither claims presentation timing.
    expect(swift.match(/min\(10_000, max\(250,/g)).toHaveLength(3);
    expect(kotlin.match(/coerceIn\(250\.0, 10_000\.0\)/g)).toHaveLength(3);
    expect(`${swift}${kotlin}`).not.toMatch(/presentedTime|addPresentedHandler|DISPLAY_PRESENT/);
  });

  it("runs the same bounded watchdog on both platforms, off the main thread, and releases it", () => {
    // Same probe interval, threshold and episode bound, in each platform's unit.
    expect(swift).toContain("probeInterval: UInt64 = 50_000_000");
    expect(swift).toContain("threshold: UInt64 = 50_000_000");
    expect(swift).toContain("maxEpisodes = 8");
    expect(kotlin).toContain("PROBE_INTERVAL_MS = 50L");
    expect(kotlin).toContain("THRESHOLD_MS = 50L");
    expect(kotlin).toContain("MAX_EPISODES = 8");
    // Its own thread or queue measures, and one probe at a time goes to the main thread.
    expect(swift).toContain('DispatchQueue(label: "flyck.telemetry.watchdog"');
    expect(swift).toContain("if outstanding == nil");
    expect(kotlin).toContain('HandlerThread("flyck-main-watchdog"');
    expect(kotlin).toContain("if (outstandingSent < 0)");
    // A probe still waiting when a window closes is reported up to then on both.
    expect(swift).toContain("outstanding = (now, true)");
    expect(kotlin).toContain("outstandingContinued = true");
    // Started without hopping through the main thread, and released on stop or runtime close.
    const observe = (source: string) =>
      source.slice(source.indexOf("observeMainThread("), source.indexOf("stopMainThread("));
    expect(observe(swift)).not.toContain("DispatchQueue.main");
    expect(observe(kotlin)).not.toContain("main.post");
    expect(swift).toContain("watchdog?.stop()");
    expect(kotlin).toContain("releaseWatchdog = com.margelo.nitro.flyck.RuntimeListeners.add");
  });
});
