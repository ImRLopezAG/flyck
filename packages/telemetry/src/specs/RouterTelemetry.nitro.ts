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

/**
 * `mainThread`: a probe posted to the main thread waited at least the threshold before it ran.
 * `scheduler`: the watchdog's own background timer fired at least the threshold late, so the
 * process (or the device) was not scheduling this thread either.
 */
export type MainThreadEpisodeKind = "mainThread" | "scheduler";
/** One observed delay, in Unix milliseconds on the native clock. */
export interface MainThreadEpisode {
  kind: MainThreadEpisodeKind;
  startMs: number;
  endMs: number;
}
/**
 * One window of a native watchdog that runs on its own background thread and posts one probe at a
 * time to the main thread. Timestamps come from the native clock, so a late delivery to JS cannot
 * create or hide a native episode. Each probe's wait is a lower bound on how long the main thread
 * was busy, with the probe interval as resolution.
 */
export interface MainThreadWindow {
  /** Unix milliseconds the window covered, native clock. */
  startMs: number;
  endMs: number;
  /** Probes the main thread answered in the window. */
  probes: number;
  /** The probe interval and the wait that counts as an episode, in milliseconds. */
  probeIntervalMs: number;
  thresholdMs: number;
  /** Main thread episodes in the window and their longest and total wait. */
  stalls: number;
  maxStallMs: number;
  totalStallMs: number;
  /** Late watchdog timer fires in the window and the longest delay among them. */
  schedulerDelays: number;
  maxSchedulerDelayMs: number;
  /** The longest episodes, at most 8 of each kind. */
  episodes: MainThreadEpisode[];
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
  /**
   * Development profiling: runs the main thread watchdog and reports once per `windowMs` (clamped
   * to 250–10000) while observed, replacing any earlier observer. Every window is reported, with or
   * without episodes, so JS can tell an observed quiet window from an unobserved one.
   */
  observeMainThread(windowMs: number, callback: (window: MainThreadWindow) => void): void;
  /** Stops the watchdog thread and releases the callback. Idempotent. */
  stopMainThread(): void;
}
