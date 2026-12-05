import { createEnvelope, serializeEnvelope, type Envelope } from "@sentry/core";
import { loadHybrid } from "../../native/hybrid";
import type { RouterTelemetry } from "../../specs/RouterTelemetry.nitro";
import type { TelemetryAdapter, TelemetryEvent } from "../events";

export interface SentryBridge {
  /** Resolves after the native SDK accepts the envelope into its durable transport. */
  captureEnvelope(envelope: string): void | Promise<void>;
  addBreadcrumb(breadcrumb: Record<string, unknown>): void;
}
export interface SentryOptions {
  release: string;
  environment?: string;
  /** Matches sourcemaps upload --dist; distinguish platform/build variants sharing a release. */
  dist?: string;
  /** Overrides the native transport for tests or a host integration. No JS HTTP session is created. */
  bridge?: SentryBridge;
}

/** Hermes stacks are `function@file:line:column` or `at function (file:line:column)`. */
export function stackFrames(stack: unknown) {
  if (typeof stack !== "string") return [];
  return stack
    .split("\n")
    .flatMap((line) => {
      const match = /(?:at\s+)?(?:(.*?)\s*[(@])?([^()@\s]+):(\d+):(\d+)\)?$/.exec(line.trim());
      return match
        ? [
            {
              function: match[1]?.trim() || "?",
              filename: /^https?:\/\//.test(match[2]!)
                ? match[2]
                : `app:///${match[2]!.replace(/\\/g, "/").split("/").at(-1)}`,
              lineno: Number(match[3]),
              colno: Number(match[4]),
              in_app: true,
            },
          ]
        : [];
    })
    .reverse();
}

export function sentry(options: SentryOptions): TelemetryAdapter {
  let native: RouterTelemetry | undefined;
  const bridge = () => options.bridge ?? (native ??= loadHybrid<RouterTelemetry>("RouterTelemetry"));
  const shared = new Set<string>();
  return {
    name: "sentry",
    async send(events) {
      const target = bridge();
      if (!target)
        throw new Error("Sentry native transport is unavailable. Run nitro-router setup with native.sentry.");
      for (const event of events) {
        for (const crumb of event.breadcrumbs ?? []) {
          const key = `${crumb.traceId}:${crumb.timestamp}`;
          if (shared.has(key)) continue;
          const breadcrumb = { category: "navigation", message: crumb.routeId, timestamp: crumb.timestamp / 1000 };
          if (options.bridge) options.bridge.addBreadcrumb(breadcrumb);
          else native!.addBreadcrumb(JSON.stringify(breadcrumb));
          shared.add(key);
          if (shared.size > 20) shared.delete(shared.values().next().value!);
        }
        if (event.type !== "error" && event.type !== "trace" && event.type !== "cold_start") {
          const breadcrumb = {
            category: event.type,
            message: event.name,
            timestamp: event.timestamp / 1000,
            data: { route: event.routeId },
          };
          if (options.bridge) options.bridge.addBreadcrumb(breadcrumb);
          else native!.addBreadcrumb(JSON.stringify(breadcrumb));
          continue;
        }
        // The native SDK only parses items whose header gives the payload's length in bytes.
        const payload = JSON.stringify(sentryEvent(event, options));
        const envelope = createEnvelope<Envelope>({ event_id: event.id, sent_at: new Date().toISOString() }, [
          [{ type: event.type === "error" ? "event" : "transaction", length: utf8Length(payload) }, payload],
        ] as unknown as Envelope[1]);
        const body = serializeEnvelope(envelope);
        if (typeof body !== "string") throw new Error("Unexpected binary Sentry envelope.");
        await target.captureEnvelope(body);
      }
    },
  };
}
/** The UTF-8 byte length of `text`, without TextEncoder, which Hermes may lack. */
function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

function sentryEvent(event: TelemetryEvent, options: SentryOptions) {
  const spans = event.spans ?? [];
  return {
    event_id: event.id,
    timestamp: event.timestamp / 1000,
    platform: "javascript",
    release: options.release,
    environment: options.environment,
    dist: options.dist,
    tags: { route: event.routeId },
    user: event.userId === undefined ? undefined : { id: event.userId },
    contexts: event.traceId
      ? { trace: { trace_id: event.traceId, span_id: spans[0]?.spanId ?? event.id.slice(0, 16), op: "navigation" } }
      : undefined,
    breadcrumbs: event.breadcrumbs?.map((crumb) => ({
      category: "navigation",
      message: crumb.routeId,
      timestamp: crumb.timestamp / 1000,
    })),
    ...(event.type === "error"
      ? {
          level: "error",
          exception: {
            values: [
              {
                type: "Error",
                value: event.properties?.message,
                stacktrace: { frames: stackFrames(event.properties?.stack) },
              },
            ],
          },
          extra: { source: event.properties?.source },
        }
      : {
          type: "transaction",
          transaction: event.name,
          start_timestamp: (spans[0]?.startTime ?? event.timestamp) / 1000,
          spans: spans.map((span) => ({
            trace_id: span.traceId,
            span_id: span.spanId,
            parent_span_id: span.parentSpanId,
            op: span.name,
            start_timestamp: span.startTime / 1000,
            timestamp: span.endTime / 1000,
            data: span.attributes,
            status: span.status.code === "ERROR" ? "internal_error" : "ok",
          })),
        }),
  };
}
