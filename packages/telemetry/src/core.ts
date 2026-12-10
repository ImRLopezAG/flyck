import { publishTelemetry } from "flyck/kit";
declare const __DEV__: boolean;
import type { NavigationBreadcrumb, TelemetryEvent, TelemetryOptions, TelemetryProperties } from "./events";
import { TelemetryQueue, type TelemetryStorage } from "./queue";
import { randomId } from "./traces";
export type * from "./events";
export type { TelemetryStorage } from "./queue";

export function createTelemetry(
  options: TelemetryOptions,
  storage: TelemetryStorage,
  nativeConsent?: (value: boolean) => void,
) {
  const persisted = storage.getString("consent");
  let consent = persisted === undefined ? options.consent === true : persisted === "true";
  nativeConsent?.(consent);
  let online = true;
  let routeId: string | undefined;
  let traceId: string | undefined;
  let userId: string | undefined;
  const queue = new TelemetryQueue(storage, options.adapters, () => consent && online);
  // Events stored before an earlier revocation (or by older versions) must not outlive it.
  if (!consent) queue.clear();
  const breadcrumbs: NavigationBreadcrumb[] = [];
  const record = (event: Omit<TelemetryEvent, "id" | "timestamp">) => {
    // Without consent nothing is collected, not even into the on-disk queue.
    if (!consent) return;
    const complete = { id: randomId(16), timestamp: Date.now(), userId, ...event, routeId: event.routeId ?? routeId };
    queue.push(complete);
    if (typeof __DEV__ !== "undefined" && __DEV__) publishTelemetry(complete);
  };
  return {
    record,
    flush: () => queue.flush(),
    setConsent(value: boolean) {
      // A failed persistence/bridge operation must never leave JS delivery enabled on revocation.
      if (!value) consent = false;
      try {
        if (!value) queue.clear();
        storage.set("consent", String(value));
      } finally {
        if (!value) nativeConsent?.(false);
      }
      if (value) nativeConsent?.(true);
      consent = value;
      if (value) void queue.flush();
    },
    setOnline(value: boolean) {
      const reconnect = value && !online;
      online = value;
      if (reconnect) void queue.flush();
    },
    setRoute(value: string | undefined) {
      routeId = value;
    },
    track(name: string, properties?: TelemetryProperties) {
      record({ type: "event", name, properties });
    },
    identify(id: string) {
      userId = id;
      record({ type: "identify", name: "identify" });
    },
    // auth — begin
    /** Forgets the user on sign-out; later events carry no user id. */
    resetIdentity() {
      userId = undefined;
    },
    // auth — end
    navigation(crumb: NavigationBreadcrumb) {
      routeId = crumb.routeId;
      traceId = crumb.traceId;
      breadcrumbs.push(crumb);
      if (breadcrumbs.length > 20) breadcrumbs.shift();
    },
    captureError(
      error: unknown,
      context: { routeId?: string; traceId?: string; source: string; spans?: TelemetryEvent["spans"] },
    ) {
      record({
        type: "error",
        name: "error",
        ...context,
        traceId: context.traceId ?? traceId,
        breadcrumbs: breadcrumbs.slice(),
        properties: {
          source: context.source,
          message: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
        },
      });
    },
  };
}

export type TelemetryClient = ReturnType<typeof createTelemetry>;
