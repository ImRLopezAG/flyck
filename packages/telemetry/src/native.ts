import { loadHybrid } from "./nativeHybrid";
import type { RouterTelemetry } from "./specs/RouterTelemetry.nitro";
// perf — begin
import type { sampleRuntimeMetrics } from "flyck/kit";
type ProbeLoader = Parameters<typeof sampleRuntimeMetrics.installNativePerfProbe>[0];
// perf — end
export function createTelemetryNative() {
  const native = loadHybrid<RouterTelemetry>("RouterTelemetry");
  if (native === undefined) return undefined;
  return {
    observeConnectivity: (online: (value: boolean) => void) => native.observeConnectivity(online),
    setConsent: (value: boolean) => native.setConsent(value),
    firstDraw: (callback: (firstDraw: number, processStart: number) => void) => native.firstDraw(callback),
  };
}

// perf — begin
/**
 * Starts one native observation that replaces any earlier one. Native stops on the main thread, so
 * a window already queued for JS is dropped by its stale token.
 */
function tokenized<W>(
  observe: (windowMs: number, callback: (window: W) => void) => void,
  stop: () => void,
): (windowMs: number, report: (window: unknown) => void) => () => void {
  let current = 0;
  return (windowMs, report) => {
    const token = ++current;
    observe(windowMs, (window) => {
      if (token === current) report(window);
    });
    return () => {
      if (token !== current) return;
      current++;
      stop();
    };
  };
}

/**
 * The development profiler's view of the telemetry bridge: display callback windows, GPU time,
 * process memory and the main thread watchdog. Independent of telemetry consent and adapters; nothing it reports reaches a vendor.
 * Returns undefined when the native module is missing.
 */
export function createPerfProbe(): ReturnType<ProbeLoader> {
  const native = loadHybrid<RouterTelemetry>("RouterTelemetry");
  if (native === undefined) return undefined;
  return {
    observeDisplayCallbacks: tokenized(
      (windowMs, callback) => native.observeDisplayCallbacks(windowMs, callback),
      () => native.stopDisplayCallbacks(),
    ),
    processMemory: () => native.processMemory(),
    gpuSupport: () => native.gpuSupport(),
    observeGpu: tokenized(
      (windowMs, callback) => native.observeGpu(windowMs, callback),
      () => native.stopGpu(),
    ),
    // A binary built before the watchdog existed lacks the method; the profiler then leaves JS
    // stalls unattributed instead of failing.
    ...(typeof native.observeMainThread === "function"
      ? {
          observeMainThread: tokenized(
            (windowMs, callback) => native.observeMainThread(windowMs, callback),
            () => native.stopMainThread(),
          ),
        }
      : {}),
  };
}
// perf — end
