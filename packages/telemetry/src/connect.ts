import { observeMiddleware } from "flyck/kit";
import { isRedirect, type AnyRoute, type AnyRouteMatch } from "@tanstack/router-core";
import type { OutletEntry } from "flyck/kit";
import type { AnyFlyck } from "flyck";
import type { SubscribableStore } from "flyck/kit";
import type { RouterInstrumentation } from "flyck/kit";
import type { RouteTelemetryOptions, TelemetryEvent, TelemetryOptions } from "./events";
import { consentState, type TelemetryClient } from "./core";
import { navigationTrace, phase, type NavigationTrace } from "./traces";

/** Connects actual router lifecycle and focus events; never copies location paths into records. */
export function connectTelemetry(
  router: AnyFlyck,
  client: TelemetryClient,
  options: TelemetryOptions,
  slot?: string,
): RouterInstrumentation {
  let current: NavigationTrace | undefined;
  let loaded = false;
  let nativeAt: number | undefined;
  let navigationKey: string | undefined;
  let pressAt: number | undefined;
  let pendingAt: number | undefined;
  const views = new Map<string, { started: number; event: Omit<TelemetryEvent, "id" | "timestamp"> }>();
  const routes = router.routesById as Record<string, AnyRoute>;
  const restores: (() => void)[] = [];
  const redirects: string[] = [];
  let loopReported = false;
  // Consumed by the navigation it predicts and bounded, so preloads never navigated to don't accumulate.
  const preloaded = new Set<string>();
  const MAX_PRELOADED = 100;
  const errors = new Set<unknown>();
  const lifetime = consentState.get(client)!;
  const reset = () => {
    current = undefined;
    loaded = false;
    nativeAt = navigationKey = pressAt = pendingAt = undefined;
    views.clear();
    redirects.length = 0;
    loopReported = false;
    preloaded.clear();
    errors.clear();
  };
  lifetime.resets.add(reset);
  const captureError = (error: unknown, routeId: string, source: string) => {
    if (!lifetime.enabled() || errors.has(error)) return;
    errors.add(error);
    client.captureError(error, { routeId, source, traceId: current?.traceId, spans: current?.spans.slice() });
  };
  const finish = (completion = "state-acknowledged") => {
    if (current === undefined) return;
    const trace = current;
    current = undefined;
    phase(trace, "native.state", trace.spans.at(-1)?.endTime ?? trace.started, Date.now(), false, {
      completion,
    });
    if (trace.sampled)
      client.record({
        type: "trace",
        name: "navigation",
        routeId: trace.routeId,
        traceId: trace.traceId,
        spans: [
          {
            traceId: trace.traceId,
            spanId: trace.rootId,
            name: "navigation",
            startTime: trace.started,
            endTime: Date.now(),
            attributes: {},
            status: { code: trace.spans.some((span) => span.status.code === "ERROR") ? "ERROR" : "OK" },
          },
          ...trace.spans,
        ],
      });
  };
  const stopStart = router.subscribe("onBeforeNavigate", ({ toLocation }) => {
    if (!lifetime.enabled()) return;
    finish("superseded");
    loaded = false;
    nativeAt = undefined;
    navigationKey = toLocation.state.__TSR_key;
    const leaf = router.getMatchedRoutes(toLocation.pathname)[0].at(-1);
    const routeId = leaf?.id ?? "__not_found__";
    current = navigationTrace(routeId, Math.min(1, Math.max(0, options.sampleRate?.performance ?? 1)));
    if (pressAt !== undefined) phase(current, "press", pressAt, current.started);
    pressAt = undefined;
    const preloadKey = `${routeId}:${toLocation.pathname}`;
    phase(current, "preload", current.started, current.started, false, { hit: preloaded.delete(preloadKey) });
    errors.clear();
    client.navigation({ routeId, timestamp: current.started, traceId: current.traceId });
  });
  const stopMiddleware = observeMiddleware((timing) => {
    if (current !== undefined && timing.navigationKey === navigationKey)
      phase(current, "middleware", Date.now() - timing.durationMs, Date.now(), timing.outcome === "error");
  });
  const stopLoad = router.subscribe("onBeforeLoad", () => {
    if (current !== undefined) phase(current, "navigation.start", current.started);
  });
  const stopResolved = router.subscribe("onResolved", () => {
    if (!lifetime.enabled() || navigationKey === undefined) return;
    for (const match of router.state.matches)
      if (match.status === "error") captureError(match.error, match.routeId, "loader");
    if (pendingAt !== undefined && current !== undefined) phase(current, "pending", pendingAt);
    pendingAt = undefined;
    redirects.length = 0;
    loopReported = false;
    loaded = true;
    if (current !== undefined) phase(current, "load", current.started);
    if (nativeAt !== undefined) finish();
  });
  const stopPending = (router.stores.matches as unknown as SubscribableStore<AnyRouteMatch[]>).subscribe((matches) => {
    if (current !== undefined && matches.some((match) => match.status === "pending" && match.isFetching === "loader"))
      pendingAt ??= Date.now();
  });
  const stopBackground = router.subscribeAppState((state) => {
    if (state === "background") {
      finish("background");
      void client.flush();
    }
  });
  for (const route of Object.values(routes)) {
    const opts = route.options as unknown as Record<string, unknown>;
    for (const name of ["beforeLoad", "loader"] as const) {
      const original = opts[name];
      if (typeof original !== "function") continue;
      const wrapped = async (args: { preload?: boolean; cause?: string; location?: { pathname: string } }) => {
        if (!lifetime.enabled()) return original(args);
        const generation = lifetime.generation;
        const trace = current;
        const started = Date.now();
        try {
          const result: unknown = await original(args);
          if (generation !== lifetime.generation) return result;
          if (args.preload && args.location) {
            const key = `${route.id}:${args.location.pathname}`;
            preloaded.delete(key);
            preloaded.add(key);
            if (preloaded.size > MAX_PRELOADED) preloaded.delete(preloaded.values().next().value!);
          }
          if (trace !== undefined && !args.preload)
            phase(trace, `${name}:${route.id}`, started, Date.now(), false, { preload: false });
          return result;
        } catch (error) {
          if (generation !== lifetime.generation) throw error;
          if (trace !== undefined && !args.preload)
            phase(trace, `${name}:${route.id}`, started, Date.now(), !isRedirect(error));
          if (isRedirect(error)) {
            if (redirects.includes(route.id) && !loopReported) {
              loopReported = true;
              captureError(
                new Error(`Redirect loop: ${[...redirects, route.id].join(" -> ")}`),
                route.id,
                "redirectLoop",
              );
            }
            if (!redirects.includes(route.id)) redirects.push(route.id);
          } else captureError(error, route.id, name);
          throw error;
        }
      };
      opts[name] = wrapped;
      restores.push(() => {
        if (opts[name] === wrapped) opts[name] = original;
      });
    }
  }
  const blur = (key: string) => {
    const view = views.get(key);
    if (view === undefined) return;
    views.delete(key);
    client.record({
      ...view.event,
      type: "event",
      name: "screen_leave",
      properties: { ...view.event.properties, screen: view.event.name, durationMs: Date.now() - view.started },
    });
  };
  return {
    captureError,
    press() {
      if (lifetime.enabled()) pressAt = Date.now();
    },
    focus(entry: OutletEntry, match: AnyRouteMatch) {
      if (!lifetime.enabled()) return;
      const route = routes[match.routeId];
      if (route === undefined || (route.children && Object.keys(route.children).length > 0)) return;
      const config = (route.options as { telemetry?: RouteTelemetryOptions }).telemetry;
      if (config?.track === false) return;
      const outlet = Object.entries(router.outlets.snapshot().outlets).find(([, entries]) =>
        entries.some((candidate) => candidate.nativeKey === entry.nativeKey),
      )?.[0];
      const tab = router.nativeLayout.tabs?.find((id) => outlet === id);
      const navigator =
        Object.values(router.navigators).find((info) => info.kind !== "tabs" && info.outlet === outlet)?.kind ??
        "stack";
      let properties: Record<string, unknown> | undefined;
      try {
        properties = config?.properties?.({ params: match.params, loaderData: match.loaderData });
      } catch (error) {
        captureError(error, match.routeId, "telemetry.properties");
      }
      const event = {
        type: "screen_view",
        name: config?.name ?? match.routeId,
        routeId: match.routeId,
        properties: { ...properties, navigator, tab, slot },
      } as const;
      // The view is recorded as the screen is entered; its time on screen follows when it leaves.
      client.setRoute(match.routeId);
      client.record(event);
      views.set(entry.nativeKey, { started: Date.now(), event });
    },
    blur,
    nativeState() {
      if (!lifetime.enabled()) return;
      nativeAt = Date.now();
      if (loaded) finish();
    },
    dispose() {
      lifetime.resets.delete(reset);
      for (const key of views.keys()) blur(key);
      finish("disposed");
      stopMiddleware();
      stopStart();
      stopLoad();
      stopResolved();
      stopPending.unsubscribe();
      stopBackground();
      for (const restore of restores) restore();
    },
  };
}
