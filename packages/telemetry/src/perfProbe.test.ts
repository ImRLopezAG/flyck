import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vite-plus/test";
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
import type { DisplayCallbackWindow, ProcessMemory } from "./specs/RouterTelemetry.nitro";
import "./index";

afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(() => {
  delete (globalThis as { __DEV__?: boolean }).__DEV__;
});

/** A RouterTelemetry stand-in with the profiling methods; windows are delivered by hand. */
function fakeHybrid(memory: ProcessMemory | undefined) {
  const hybrid = {
    reports: [] as ((window: DisplayCallbackWindow) => void)[],
    observeDisplayCallbacks: vi.fn((_windowMs: number, report: (window: DisplayCallbackWindow) => void) => {
      hybrid.reports.push(report);
    }),
    stopDisplayCallbacks: vi.fn(),
    processMemory: vi.fn(() => memory),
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

describe("native bridge consistency", () => {
  const read = (path: string) => readFileSync(join(import.meta.dirname, path), "utf8");
  const swift = read("../ios/HybridRouterTelemetry.swift");
  const kotlin = read("../android/src/main/java/com/margelo/nitro/flyck_telemetry/HybridRouterTelemetry.kt");
  const swiftSpec = read("../nitrogen/generated/apple/swift/HybridRouterTelemetrySpec.swift");
  const kotlinSpec = read(
    "../nitrogen/generated/android/kotlin/com/margelo/nitro/flyck_telemetry/HybridRouterTelemetrySpec.kt",
  );

  it("implements every generated profiling method on both platforms", () => {
    for (const method of ["observeDisplayCallbacks", "stopDisplayCallbacks", "processMemory"]) {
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
});
