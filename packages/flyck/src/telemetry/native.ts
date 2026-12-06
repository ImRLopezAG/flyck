import { loadHybrid } from "../native/hybrid";
import type { RouterTelemetry } from "../specs/RouterTelemetry.nitro";
export function createTelemetryNative() {
  const native = loadHybrid<RouterTelemetry>("RouterTelemetry");
  if (native === undefined) return undefined;
  return {
    observeConnectivity: (online: (value: boolean) => void) => native.observeConnectivity(online),
    setConsent: (value: boolean) => native.setConsent(value),
    firstDraw: (callback: (firstDraw: number, processStart: number) => void) => native.firstDraw(callback),
  };
}
