import { loadHybrid } from "../native/hybrid";
import type { RouterTelemetry } from "../specs/RouterTelemetry.nitro";
export function createTelemetryNative(online: (value: boolean) => void) {
  const native = loadHybrid<RouterTelemetry>("RouterTelemetry");
  if (native === undefined) return undefined;
  native.observeConnectivity(online);
  return { firstDraw: (callback: (firstDraw: number, processStart: number) => void) => native.firstDraw(callback) };
}
