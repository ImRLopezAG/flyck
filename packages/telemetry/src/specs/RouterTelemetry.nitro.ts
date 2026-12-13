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

/**
 * `frameGpuDuration`: Android FrameMetrics GPU time of each frame the app's window rendered (API 31+).
 * `processGpuTime`: GPU time iOS charged to this process; the system compositor's work is not in it.
 */
export type GpuMeasure = "frameGpuDuration" | "processGpuTime";
/** `platformUnsupported`: no public API on this OS or device. `osTooOld`: a newer OS version has one. */
export type GpuSupportStatus = "supported" | "platformUnsupported" | "osTooOld";
export interface GpuSupport {
  status: GpuSupportStatus;
  /** What `observeGpu` reports on this platform. */
  measure: GpuMeasure;
}
/** One window of GPU time. */
export interface GpuWindow {
  measure: GpuMeasure;
  /** Milliseconds the window covered. */
  windowMs: number;
  /** Frames with a GPU duration; 0 for `processGpuTime`, which is not per frame. */
  frames: number;
  /** Total GPU milliseconds in the window. */
  gpuMs: number;
  /** The longest single frame's GPU milliseconds; 0 for `processGpuTime`. */
  maxFrameGpuMs: number;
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
  /** Development profiling: whether this device can report GPU time, and which measure. */
  gpuSupport(): GpuSupport;
  /**
   * Development profiling: reports GPU time once per `windowMs` (clamped to 250–10000) while
   * observed, replacing any earlier observer. Does nothing when `gpuSupport` is not supported.
   * Android reports nothing for a window in which the app rendered no frames.
   */
  observeGpu(windowMs: number, callback: (window: GpuWindow) => void): void;
  /** Stops GPU sampling and releases the callback. Idempotent. */
  stopGpu(): void;
}
