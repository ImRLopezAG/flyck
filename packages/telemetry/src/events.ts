export type TelemetryProperties = Record<string, unknown>;

export type { NavigationBreadcrumb, TelemetryEvent, NavigationSpan } from "flyck/kit";
import type { TelemetryEvent } from "flyck/kit";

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
