// Must stay the first import: the plugin loads this module ahead of nitro-router/entry, and its
// imports reach router-core, whose serializer reads well-known symbols that Hermes lacks.
import "../polyfills";
import { observeGlobalErrors } from "./global";
import { MMKV } from "nitro-mmkv";
import { installInstrumentation, installStartupObserver } from "../router/instrumentation";
import { connectTelemetry } from "./connect";
import { createTelemetry, type TelemetryClient } from "./core";
import type { TelemetryOptions, TelemetryProperties } from "./events";
import { createTelemetryNative } from "./native";
export type * from "./events";
export { createTelemetry } from "./core";
export type { TelemetryClient, TelemetryStorage } from "./core";

let client: TelemetryClient | undefined;
let config: TelemetryOptions | undefined;
let native: ReturnType<typeof createTelemetryNative>;
let bundleLoad = Date.now();
let splash: number | undefined;
installStartupObserver((mark) => {
  if (mark === "bundleLoad") bundleLoad = Date.now();
  if (mark === "splash") splash = Date.now();
  if (mark === "firstDraw")
    native?.firstDraw((firstDraw, processStart) => {
      client?.record({
        type: "cold_start",
        name: "cold_start",
        properties: { processStart, splash, bundleLoad, firstDraw, durationMs: firstDraw - processStart },
      });
    });
});
installInstrumentation((router, slot) => {
  const own = router.routeTree.options.telemetry;
  if (slot === undefined) config = own && "adapters" in own ? own : undefined;
  if (config === undefined) return undefined;
  if (client === undefined) {
    client = createTelemetry(config, new MMKV({ id: "nitro-router.telemetry" }));
    observeGlobalErrors((error, source) => client?.captureError(error, { source }));
    native = createTelemetryNative((online) => client?.setOnline(online));
  }
  return connectTelemetry(router, client, config, slot);
});
/** Public app telemetry. Calls before an enabled router exists are no-ops. */
export const telemetry = {
  setConsent(value: boolean) {
    client?.setConsent(value);
  },
  track(name: string, properties?: TelemetryProperties) {
    client?.track(name, properties);
  },
  identify(id: string) {
    client?.identify(id);
  },
  /** Also accepts connectivity from an app's existing network monitor. */
  setOnline(value: boolean) {
    client?.setOnline(value);
  },
  flush: () => client?.flush() ?? Promise.resolve(),
};
