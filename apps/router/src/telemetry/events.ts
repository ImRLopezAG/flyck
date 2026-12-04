export type TelemetryProperties = Record<string, unknown>;

export interface NavigationBreadcrumb {
  routeId: string;
  timestamp: number;
  traceId: string;
}

/** Vendor-neutral records. Route identifiers are patterns; paths and params are never inferred. */
export interface TelemetryEvent {
  id: string;
  type: "event" | "identify" | "screen_view" | "trace" | "error" | "cold_start";
  name: string;
  timestamp: number;
  routeId?: string;
  userId?: string;
  properties?: TelemetryProperties;
  traceId?: string;
  spans?: NavigationSpan[];
  breadcrumbs?: NavigationBreadcrumb[];
}

/** OpenTelemetry's identifiers and timing, expressed as Unix milliseconds. */
export interface NavigationSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  startTime: number;
  endTime: number;
  attributes: TelemetryProperties;
  status: { code: "OK" | "ERROR" | "UNSET" };
}

export interface TelemetryAdapter {
  /** Stable queue destination: changing a name makes it a new destination. */
  name: string;
  /** Resolve only after the complete batch is accepted. Failed batches are retried. */
  send(events: TelemetryEvent[]): void | Promise<void>;
}

export interface RouteTelemetryOptions {
  name?: string;
  track?: boolean;
  /** Explicitly opt data into telemetry. Nothing from params or loaderData is copied otherwise. */
  properties?: (args: { params: Record<string, string>; loaderData: unknown }) => TelemetryProperties;
}

export interface TelemetryOptions {
  adapters: readonly TelemetryAdapter[];
  consent?: boolean;
  sampleRate?: { performance?: number };
}
