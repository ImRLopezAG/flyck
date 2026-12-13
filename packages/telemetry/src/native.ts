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
 * The development profiler's view of the telemetry bridge: display callback windows and process
 * memory. Independent of telemetry consent and adapters; nothing it reports reaches a vendor.
 * Returns undefined when the native module is missing.
 */
export function createPerfProbe(): ReturnType<ProbeLoader> {
  const native = loadHybrid<RouterTelemetry>("RouterTelemetry");
  if (native === undefined) return undefined;
  // Native stops on the main thread; a window already queued for JS is dropped by its stale token.
  let current = 0;
  return {
    observeDisplayCallbacks(windowMs, report) {
      const token = ++current;
      native.observeDisplayCallbacks(windowMs, (window) => {
        if (token === current) report(window);
      });
      return () => {
        if (token !== current) return;
        current++;
        native.stopDisplayCallbacks();
      };
    },
    processMemory: () => native.processMemory(),
  };
}
// perf — end
