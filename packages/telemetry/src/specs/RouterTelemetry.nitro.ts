import { Android, iOS, type HybridObject } from "nitro-core";
export * from "#nitro/RouterTelemetry";

/**
 * One window of main-thread display callbacks (CADisplayLink on iOS, Choreographer on Android).
 * Intervals are between the vsync timestamps the platform gives consecutive callbacks, so a
 * blocked main thread shows up as a long interval. They are not GPU or compositor frame times.
 */
export interface DisplayCallbackWindow {
  /** Milliseconds from the window's first to its last callback timestamp. */
  windowMs: number;
  /** Intervals measured in the window. */
  intervals: number;
  /** The display's nominal refresh interval, in milliseconds. */
  expectedIntervalMs: number;
  meanIntervalMs: number;
  maxIntervalMs: number;
  /** Intervals longer than 1.5 times the expected one: at least one refresh had no callback. */
  lateIntervals: number;
}

/** iOS reports the physical footprint (what jetsam counts); Android the resident set size. */
export type ProcessMemoryMeasure = "physFootprint" | "residentSetSize";
export interface ProcessMemory {
  bytes: number;
  measure: ProcessMemoryMeasure;
}

@Android({ language: "kotlin", implementation: { className: "HybridRouterTelemetry" } })
@iOS({ language: "swift", implementation: { className: "HybridRouterTelemetry" } })
export declare class RouterTelemetry extends HybridObject {
  public constructor();
  /** Persists the launch-time native consent mirror; revocation discards native reports. */
  setConsent(consent: boolean): void;
  /** Unix milliseconds, from the OS process start through the next committed display frame. */
  firstDraw(callback: (firstDraw: number, processStart: number) => void): void;
  captureEnvelope(envelope: string): void;
  addBreadcrumb(breadcrumb: string): void;
  observeConnectivity(callback: (online: boolean) => void): void;
  /**
   * Development profiling: reports display callback intervals once per `windowMs` (clamped to
   * 250–10000) while observed, replacing any earlier observer. Windows without callbacks report nothing.
   */
  observeDisplayCallbacks(windowMs: number, callback: (window: DisplayCallbackWindow) => void): void;
  /** Stops display callback sampling and releases the callback. Idempotent. */
  stopDisplayCallbacks(): void;
  /** Development profiling: this process's memory now, or undefined when the platform will not say. */
  processMemory(): ProcessMemory | undefined;
}
