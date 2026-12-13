// Must stay the first import: the plugin loads this module ahead of flyck/entry, and its
// imports reach router-core, whose serializer reads well-known symbols that Hermes lacks.
import "flyck/polyfills";
import "./augment";
import { NitroModules } from "nitro-core";
import { observeNativeErrors } from "./nativeErrors";
import { observeGlobalErrors } from "./global";
import { MMKV } from "nitro-mmkv";
import { installInstrumentation, installStartupObserver } from "flyck/kit";
// perf — begin
import { sampleRuntimeMetrics, recordPerf } from "flyck/kit";
/** Defined by the bundler: true in development, false in release builds. */
declare const __DEV__: boolean;
// perf — end
import { connectTelemetry } from "./connect";
import { createTelemetry, type TelemetryClient } from "./core";
import type { TelemetryOptions, TelemetryProperties } from "./events";
import { createTelemetryNative } from "./native";
// perf — begin
import { createPerfProbe } from "./native";
// perf — end
// auth — begin

// auth — end
// flags — begin
import { observeInstrumentation } from "flyck/kit";
// flags — end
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
      // perf — begin
      // Only the platform knows process start; the development stream gets it as a native measure.
      if (typeof __DEV__ !== "undefined" && __DEV__)
        recordPerf({
          kind: "startup",
          source: "native",
          mark: "processToFirstDraw",
          durationMs: firstDraw - processStart,
        });
      // perf — end
      client?.record({
        type: "cold_start",
        name: "cold_start",
        properties: { processStart, splash, bundleLoad, firstDraw, durationMs: firstDraw - processStart },
      });
    });
  // perf — begin
  // Without a connected native module (telemetry off, or the module missing) there is no process
  // start to measure; say so instead of guessing.
  if (mark === "firstDraw" && native === undefined && typeof __DEV__ !== "undefined" && __DEV__)
    recordPerf({ kind: "unavailable", source: "native", metric: "processStart", reason: "noNativeProbe" });
  // perf — end
});
// perf — begin
// Development builds supply native display callback timing and process memory to the profiler,
// loaded only once something observes it. Release builds drop this with the __DEV__ branch.
if (typeof __DEV__ !== "undefined" && __DEV__) sampleRuntimeMetrics.installNativePerfProbe(createPerfProbe);
// perf — end
installInstrumentation((router, slot) => {
  const own = router.routeTree.options.telemetry;
  if (slot === undefined) config = own && "adapters" in own ? own : undefined;
  if (config === undefined) return undefined;
  if (client === undefined) {
    native = createTelemetryNative();
    client = createTelemetry(config, new MMKV({ id: "flyck.telemetry" }), native?.setConsent);
    native?.observeConnectivity((online) => client?.setOnline(online));
    observeGlobalErrors((error, source) => client?.captureError(error, { source }));
    observeNativeErrors((error, source) => client?.captureError(error, { source }), NitroModules);
    // auth — begin
    if (identity !== undefined) client.identify(identity);
    // auth — end
  }
  return connectTelemetry(router, client, config, slot);
});
// auth — begin
// createAuth's sign-in identifies the user and sign-out forgets them. A session restored
// before the first router connects is applied when the client is created.
let identity: string | undefined;
observeInstrumentation((summary) => {
  if (summary.type !== "auth") return;
  identity = summary.status === "signedIn" ? summary.userId : undefined;
  if (identity !== undefined) client?.identify(identity);
  else client?.resetIdentity();
});
// auth — end
// flags — begin
// An experiment's first shown variant is reported as it happens, with no call from the app.
observeInstrumentation((event) => {
  if (event.type === "exposure") {
    const { type: _, ...exposure } = event;
    client?.track("experiment_exposure", exposure);
  }
  if (event.type === "purchase") client?.track(event.name, event.properties);
});
// flags — end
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
  // auth — begin
  /** Forgets the identified user; createAuth calls it on sign-out. */
  resetIdentity() {
    client?.resetIdentity();
  },
  // auth — end
  /** Also accepts connectivity from an app's existing network monitor. */
  setOnline(value: boolean) {
    client?.setOnline(value);
  },
  flush: () => client?.flush() ?? Promise.resolve(),
};

// purchases — begin

// purchases — end

// optional-sync — begin
import { observeSyncSpans } from "flyck/kit";
observeSyncSpans((span) => client?.record({ type: "trace", name: span.name, traceId: span.traceId, spans: [span] }));
// optional-sync — end
