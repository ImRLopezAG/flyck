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
