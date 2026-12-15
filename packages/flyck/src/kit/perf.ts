// Development profiling: a bounded, in-memory stream of typed numeric samples with closed labels.
// It never carries URLs, SQL, parameters, payloads, headers or user identifiers, never persists and
// never reaches a telemetry vendor. Stall probes also run during cold start. All
// call sites guard on `__DEV__` so release bundles drop them.
import type { AnyRouteMatch } from "@tanstack/router-core";
import { isRedirectState } from "../history/outletHistory";

/** Defined by the bundler: true in development, false in release builds. */
declare const __DEV__: boolean;

/** Whether this runtime is a development build. A runtime without the flag (tests, other bundlers) is not. */
export const isDevelopment = () => typeof __DEV__ !== "undefined" && __DEV__;

/**
 * Where a number was measured. `js` is time on the JavaScript thread, which is not a displayed
 * frame; `native` comes from the platform, such as process start, display callbacks, GPU time or
 * process memory.
 */
export type PerfSource = "js" | "native";
export type RenderPhase = "mount" | "update" | "nested-update";
export type NavigationOutcome = "resolved" | "redirect" | "notFound" | "error" | "cancelled";
export type HttpMethod = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" | "OTHER";
export type NetworkOutcome = "ok" | "httpError" | "aborted" | "failed";
export type DatabaseOperation = "query" | "exec" | "run" | "transaction" | "push" | "pull";
export type StartupMark = "bundleLoad" | "splash" | "firstDraw" | "processToFirstDraw";
/**
 * Measurements flyck cannot take on this host, reported instead of a made-up number. `frameTime`
 * is display callback timing, `gpuTime` GPU work and `presentTime` when a frame reached the display.
 */
export type UnavailableMetric =
  | "frameTime"
  | "gpuTime"
  | "presentTime"
  | "processMemory"
  | "jsHeap"
  | "processStart"
  | "jsStall"
  | "mainThreadStall";
/**
 * How a JS stall lines up with what the native watchdog measured on its own clock over the same
 * span. Overlap is timing, not cause: either thread may have been waiting on the other.
 * - `nativeMainOverlap`: the main thread was also observed blocked during the stall.
 * - `nativeSchedulerOverlap`: the main thread was not, but the watchdog's own thread ran late, so
 *   the process or device was not scheduling threads on time (CPU contention, suspension).
 * - `noNativeStall`: the watchdog covered the whole stall and saw neither kind of delay.
 * - `nativeUnobserved`: no native coverage for the stall, or the window it fell in dropped episodes.
 */
export type StallAttribution = "nativeMainOverlap" | "nativeSchedulerOverlap" | "noNativeStall" | "nativeUnobserved";
/** When the stall was detected: before the first draw, while a navigation was pending, or otherwise. */
export type StallPhase = "startup" | "navigation" | "steady";
/** First-party packages whose initialization flyck times; any other extension is `(other)`. */
export const PERF_PACKAGES = [
  "flyck:splash",
  "flyck:capabilities",
  "@flyck/activity",
  "@flyck/auth",
  "@flyck/camera",
  "@flyck/db",
  "@flyck/device",
  "@flyck/devtools",
  "@flyck/env",
  "@flyck/flags",
  "@flyck/forms",
  "@flyck/i18n",
  "@flyck/image",
  "@flyck/list",
  "@flyck/notifications",
  "@flyck/permissions",
  "@flyck/purchases",
  "@flyck/share",
  "@flyck/splash",
  "@flyck/spotlight",
  "@flyck/style",
  "@flyck/tasks",
  "@flyck/telemetry",
  "@flyck/ui",
  "@flyck/updates",
  "@flyck/video",
  "(other)",
] as const;
export type PerfPackage = (typeof PERF_PACKAGES)[number];
/** `register`: its extension was defined. `bootstrap` and `connect`: its synchronous hook ran. */
export type PackageInitPhase = "register" | "bootstrap" | "connect";
/**
 * `platformUnsupported`: the OS has no public API for it. `osTooOld`: a newer OS version has one.
 * The others: no native probe installed, its module missing, or the runtime failed to provide it.
 */
export type UnavailableReason =
  | "noNativeProbe"
  | "unsupportedRuntime"
  | "nativeModuleMissing"
  | "platformUnsupported"
  | "osTooOld";
/**
 * `frameGpuDuration`: Android FrameMetrics GPU time of each frame the app's window rendered.
 * `processGpuTime`: GPU time iOS charged to this process; the system compositor's work is not in it.
 */
export type GpuMeasure = "frameGpuDuration" | "processGpuTime";
/** iOS reports the physical footprint (what jetsam counts); Android the resident set size. */
export type ProcessMemoryMeasure = "physFootprint" | "residentSetSize";

interface Base {
  /** Process-local sequence number; windows relay the same sample, so viewers dedupe on it. */
  id: number;
  /** Milliseconds since the epoch, when the sample was recorded. */
  at: number;
}
export type PerfSample = Base &
  (
    | {
        kind: "render";
        source: "js";
        /** A closed set: flyck labels its own profilers, never app component names. */
        label: "root";
        phase: RenderPhase;
        /** React's commit duration for the subtree on the JS thread. */
        actualMs: number;
        baseMs: number;
      }
    | { kind: "navigation"; source: "js"; routeId: string; outcome: NavigationOutcome; durationMs: number }
    | {
        kind: "network";
        source: "js";
        method: HttpMethod;
        outcome: NetworkOutcome;
        /** The HTTP status for completed responses; absent when none arrived. */
        status?: number;
        /** Time until the response headers, or until the request failed. */
        durationMs: number;
      }
    | {
        kind: "query";
        source: "js";
        operation: DatabaseOperation;
        outcome: "ok" | "error";
        /** Call to settle, including the wait for the connection's queue. */
        durationMs: number;
        /** Time spent waiting for the queue before running. */
        waitMs: number;
        rows?: number;
      }
    | {
        kind: "startup";
        source: PerfSource;
        mark: StartupMark;
        /** JS marks: since flyck's bundle evaluated. Native: process start to first draw. */
        durationMs: number;
      }
    | { kind: "memory"; source: "js"; metric: "jsHeap"; bytes: number }
    | { kind: "memory"; source: "native"; metric: ProcessMemoryMeasure; bytes: number }
    | {
        kind: "frames";
        source: "native";
        /**
         * One window of intervals between the vsync timestamps of consecutive main-thread display
         * callbacks (CADisplayLink, Choreographer). Not GPU or compositor frame times.
         */
        windowMs: number;
        intervals: number;
        /** The display's nominal refresh interval. */
        expectedIntervalMs: number;
        meanIntervalMs: number;
        maxIntervalMs: number;
        /** Intervals over 1.5 times the expected one: at least one refresh had no callback. */
        lateIntervals: number;
      }
    | {
        kind: "gpu";
        source: "native";
        measure: "frameGpuDuration";
        windowMs: number;
        /** Frames the window rendered with a GPU duration. */
        frames: number;
        meanMs: number;
        maxMs: number;
      }
    | {
        kind: "gpu";
        source: "native";
        measure: "processGpuTime";
        windowMs: number;
        /** GPU time charged to the process during the window; not per frame. */
        gpuMs: number;
      }
    | {
        kind: "package";
        source: "js";
        package: PerfPackage;
        phase: "register";
        /** When the extension was defined, since flyck's modules evaluated. */
        atMs: number;
        /**
         * Since the previous registration (or flyck's modules, for the first). It covers every
         * module evaluated in between, which is mostly, not only, this package's own modules.
         */
        sincePreviousMs: number;
      }
    | {
        kind: "package";
        source: "js";
        package: PerfPackage;
        phase: "bootstrap" | "connect";
        /** The synchronous hook's duration on the JS thread; work it starts asynchronously is not in it. */
        durationMs: number;
      }
    | {
        kind: "stall";
        source: "native";
        thread: "main";
        /** One watchdog window that observed at least one episode; quiet windows are not reported. */
        windowMs: number;
        probes: number;
        thresholdMs: number;
        /** Main thread episodes: a probe waited at least `thresholdMs`. Lower bounds on blocking. */
        stalls: number;
        maxStallMs: number;
        totalStallMs: number;
        /** The watchdog's own thread ran at least `thresholdMs` late. */
        schedulerDelays: number;
        maxSchedulerDelayMs: number;
      }
    | {
        kind: "stall";
        source: "js";
        thread: "js";
        /** One window with at least one JS timer that ran `thresholdMs` or more late. */
        windowMs: number;
        thresholdMs: number;
        stalls: number;
        maxStallMs: number;
        totalStallMs: number;
        /** Stalls by how they line up with the native watchdog; they add up to `stalls`. */
        nativeMainOverlap: number;
        nativeSchedulerOverlap: number;
        noNativeStall: number;
        nativeUnobserved: number;
        /** The longest stall's attribution and phase. */
        longestAttribution: StallAttribution;
        longestPhase: StallPhase;
      }
    | { kind: "unavailable"; source: PerfSource; metric: UnavailableMetric; reason: UnavailableReason }
  );

/** What a probe hands to `recordPerf`; the stream assigns `id` and `at`. */
export type PerfInput = PerfSample extends infer S ? (S extends PerfSample ? Omit<S, "id" | "at"> : never) : never;

export const PERF_ROUTE_ID_MAX = 128;
/** Route ids are patterns such as `/notes/$id`. Anything else is replaced rather than relayed. */
const ROUTE_ID = /^[A-Za-z0-9_$/().\-[\]]+$/;
export function sanitizeRouteId(value: unknown): string {
  if (typeof value !== "string" || value === "" || value.length > PERF_ROUTE_ID_MAX || !ROUTE_ID.test(value))
    return "(unknown)";
  // A literal segment made of digits or a long hex/uuid-like token may be an identifier: drop it.
  return value
    .split("/")
    .map((segment) => (/^\d+$/.test(segment) || /^[0-9a-f-]{16,}$/i.test(segment) ? "(id)" : segment))
    .join("/");
}

const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (values as readonly string[]).includes(value);
/** A finite, non-negative number rounded to hundredths, or undefined. */
const amount = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : undefined;
const count = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
const METHODS: readonly HttpMethod[] = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "OTHER"];
const GPU_MEASURES: readonly GpuMeasure[] = ["frameGpuDuration", "processGpuTime"];
const UNAVAILABLE_METRICS: readonly UnavailableMetric[] = [
  "frameTime",
  "gpuTime",
  "presentTime",
  "processMemory",
  "jsHeap",
  "processStart",
  "jsStall",
  "mainThreadStall",
];
const ATTRIBUTIONS: readonly StallAttribution[] = [
  "nativeMainOverlap",
  "nativeSchedulerOverlap",
  "noNativeStall",
  "nativeUnobserved",
];
const STALL_PHASES: readonly StallPhase[] = ["startup", "navigation", "steady"];
/** A closed package label: first-party names as they are, anything else `(other)`. */
export const perfPackage = (name: unknown): PerfPackage =>
  oneOf(PERF_PACKAGES, name) && name !== "(other)" ? name : "(other)";
const UNAVAILABLE_REASONS: readonly UnavailableReason[] = [
  "noNativeProbe",
  "unsupportedRuntime",
  "nativeModuleMissing",
  "platformUnsupported",
  "osTooOld",
];

/**
 * Copies only the known fields of a sample, with closed labels checked and numbers clamped.
 * Returns undefined for anything malformed, so a probe bug can never leak an arbitrary value.
 */
export function sanitizePerf(input: unknown): PerfInput | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  const value = input as Record<string, unknown>;
  switch (value.kind) {
    case "render": {
      const actualMs = amount(value.actualMs);
      const baseMs = amount(value.baseMs);
      if (value.label !== "root" || !oneOf(["mount", "update", "nested-update"], value.phase)) return undefined;
      if (actualMs === undefined || baseMs === undefined) return undefined;
      return { kind: "render", source: "js", label: "root", phase: value.phase, actualMs, baseMs };
    }
    case "navigation": {
      const durationMs = amount(value.durationMs);
      if (durationMs === undefined || !oneOf(["resolved", "redirect", "notFound", "error", "cancelled"], value.outcome))
        return undefined;
      return {
        kind: "navigation",
        source: "js",
        routeId: sanitizeRouteId(value.routeId),
        outcome: value.outcome,
        durationMs,
      };
    }
    case "network": {
      const durationMs = amount(value.durationMs);
      if (durationMs === undefined || !oneOf(["ok", "httpError", "aborted", "failed"], value.outcome)) return undefined;
      const method = oneOf(METHODS, value.method) ? value.method : "OTHER";
      const status =
        typeof value.status === "number" && Number.isInteger(value.status) && value.status >= 100 && value.status < 600
          ? value.status
          : undefined;
      return {
        kind: "network",
        source: "js",
        method,
        outcome: value.outcome,
        ...(status === undefined ? {} : { status }),
        durationMs,
      };
    }
    case "query": {
      const durationMs = amount(value.durationMs);
      const waitMs = amount(value.waitMs) ?? 0;
      if (durationMs === undefined || !oneOf(["ok", "error"], value.outcome)) return undefined;
      if (!oneOf(["query", "exec", "run", "transaction", "push", "pull"], value.operation)) return undefined;
      const rows =
        typeof value.rows === "number" && Number.isSafeInteger(value.rows) && value.rows >= 0 ? value.rows : undefined;
      return {
        kind: "query",
        source: "js",
        operation: value.operation,
        outcome: value.outcome,
        durationMs,
        waitMs,
        ...(rows === undefined ? {} : { rows }),
      };
    }
    case "startup": {
      const durationMs = amount(value.durationMs);
      if (durationMs === undefined || !oneOf(["js", "native"], value.source)) return undefined;
      if (!oneOf(["bundleLoad", "splash", "firstDraw", "processToFirstDraw"], value.mark)) return undefined;
      // Only the platform knows process start.
      if ((value.mark === "processToFirstDraw") !== (value.source === "native")) return undefined;
      return { kind: "startup", source: value.source, mark: value.mark, durationMs };
    }
    case "memory": {
      const bytes = amount(value.bytes);
      if (bytes === undefined) return undefined;
      if (value.source === "js" && value.metric === "jsHeap")
        return { kind: "memory", source: "js", metric: "jsHeap", bytes: Math.round(bytes) };
      if (value.source === "native" && oneOf(["physFootprint", "residentSetSize"], value.metric))
        return { kind: "memory", source: "native", metric: value.metric, bytes: Math.round(bytes) };
      return undefined;
    }
    case "frames": {
      if (value.source !== "native") return undefined;
      const intervals = count(value.intervals);
      const lateIntervals = count(value.lateIntervals);
      const windowMs = amount(value.windowMs);
      const expectedIntervalMs = amount(value.expectedIntervalMs);
      const meanIntervalMs = amount(value.meanIntervalMs);
      const maxIntervalMs = amount(value.maxIntervalMs);
      if (intervals === undefined || intervals === 0 || lateIntervals === undefined || lateIntervals > intervals)
        return undefined;
      if (windowMs === undefined || expectedIntervalMs === undefined || meanIntervalMs === undefined) return undefined;
      if (maxIntervalMs === undefined || maxIntervalMs < meanIntervalMs) return undefined;
      return {
        kind: "frames",
        source: "native",
        windowMs,
        intervals,
        expectedIntervalMs,
        meanIntervalMs,
        maxIntervalMs,
        lateIntervals,
      };
    }
    case "gpu": {
      const windowMs = amount(value.windowMs);
      if (value.source !== "native" || windowMs === undefined) return undefined;
      if (value.measure === "processGpuTime") {
        const gpuMs = amount(value.gpuMs);
        if (gpuMs === undefined) return undefined;
        return { kind: "gpu", source: "native", measure: "processGpuTime", windowMs, gpuMs };
      }
      if (value.measure !== "frameGpuDuration") return undefined;
      const frames = count(value.frames);
      const meanMs = amount(value.meanMs);
      const maxMs = amount(value.maxMs);
      if (frames === undefined || frames === 0 || meanMs === undefined || maxMs === undefined || maxMs < meanMs)
        return undefined;
      return { kind: "gpu", source: "native", measure: "frameGpuDuration", windowMs, frames, meanMs, maxMs };
    }
    case "package": {
      if (value.source !== "js") return undefined;
      const label = perfPackage(value.package);
      if (value.phase === "register") {
        const atMs = amount(value.atMs);
        const sincePreviousMs = amount(value.sincePreviousMs);
        if (atMs === undefined || sincePreviousMs === undefined) return undefined;
        return { kind: "package", source: "js", package: label, phase: "register", atMs, sincePreviousMs };
      }
      const durationMs = amount(value.durationMs);
      if (durationMs === undefined || !oneOf(["bootstrap", "connect"], value.phase)) return undefined;
      return { kind: "package", source: "js", package: label, phase: value.phase, durationMs };
    }
    case "stall": {
      const windowMs = amount(value.windowMs);
      const thresholdMs = amount(value.thresholdMs);
      const stalls = count(value.stalls);
      const maxStallMs = amount(value.maxStallMs);
      const totalStallMs = amount(value.totalStallMs);
      if (windowMs === undefined || thresholdMs === undefined || stalls === undefined) return undefined;
      if (maxStallMs === undefined || totalStallMs === undefined || totalStallMs < maxStallMs) return undefined;
      if (value.source === "native" && value.thread === "main") {
        const probes = count(value.probes);
        const schedulerDelays = count(value.schedulerDelays);
        const maxSchedulerDelayMs = amount(value.maxSchedulerDelayMs);
        if (probes === undefined || schedulerDelays === undefined || maxSchedulerDelayMs === undefined)
          return undefined;
        if (stalls + schedulerDelays === 0) return undefined;
        return {
          kind: "stall",
          source: "native",
          thread: "main",
          windowMs,
          probes,
          thresholdMs,
          stalls,
          maxStallMs,
          totalStallMs,
          schedulerDelays,
          maxSchedulerDelayMs,
        };
      }
      if (value.source !== "js" || value.thread !== "js" || stalls === 0) return undefined;
      const nativeMainOverlap = count(value.nativeMainOverlap);
      const nativeSchedulerOverlap = count(value.nativeSchedulerOverlap);
      const noNativeStall = count(value.noNativeStall);
      const nativeUnobserved = count(value.nativeUnobserved);
      if (
        nativeMainOverlap === undefined ||
        nativeSchedulerOverlap === undefined ||
        noNativeStall === undefined ||
        nativeUnobserved === undefined ||
        nativeMainOverlap + nativeSchedulerOverlap + noNativeStall + nativeUnobserved !== stalls
      )
        return undefined;
      if (!oneOf(ATTRIBUTIONS, value.longestAttribution) || !oneOf(STALL_PHASES, value.longestPhase)) return undefined;
      return {
        kind: "stall",
        source: "js",
        thread: "js",
        windowMs,
        thresholdMs,
        stalls,
        maxStallMs,
        totalStallMs,
        nativeMainOverlap,
        nativeSchedulerOverlap,
        noNativeStall,
        nativeUnobserved,
        longestAttribution: value.longestAttribution,
        longestPhase: value.longestPhase,
      };
    }
    case "unavailable":
      if (!oneOf(["js", "native"], value.source)) return undefined;
      if (!oneOf(UNAVAILABLE_METRICS, value.metric)) return undefined;
      if (!oneOf(UNAVAILABLE_REASONS, value.reason)) return undefined;
      return { kind: "unavailable", source: value.source, metric: value.metric, reason: value.reason };
    default:
      return undefined;
  }
}

const listeners = new Set<(sample: PerfSample) => void>();
/** Startup happens before any inspector connects; its few marks are kept and replayed to each observer. */
const startup = new Map<string, PerfSample>();
/** Cold start package timings and stalls, kept in order up to `PERF_EARLY_MAX` and replayed likewise. */
const early: PerfSample[] = [];
let earlyDropped = 0;
let nextId = 0;

// native — begin
/** How long a native display callback or GPU window is; the platform reports one sample per window. */
export const PERF_DISPLAY_WINDOW_MS = 1000;
/**
 * What a native module supplies to the development stream. Values it reports are untrusted and
 * pass through `sanitizePerf` like any other.
 */
export interface NativePerfProbe {
  /** Starts reporting display callback windows; returns an idempotent stop that releases `report`. */
  observeDisplayCallbacks(windowMs: number, report: (window: unknown) => void): () => void;
  /** Process memory now as `{ bytes, measure }`, or undefined when the platform will not say. */
  processMemory(): unknown;
  /**
   * Whether this device can measure GPU time, as `{ status, measure }`: `status` is `supported`,
   * `platformUnsupported` or `osTooOld`, `measure` a `GpuMeasure`. Probes without it report no GPU time.
   */
  gpuSupport?(): unknown;
  /**
   * Starts reporting GPU windows `{ measure, windowMs, frames, gpuMs, maxFrameGpuMs }`, where `gpuMs`
   * is the window's total GPU time. Called only when `gpuSupport` says supported. Returns an
   * idempotent stop that releases `report`.
   */
  observeGpu?(windowMs: number, report: (window: unknown) => void): () => void;
  /**
   * Starts the native main thread watchdog, reporting every window as `{ startMs, endMs, probes,
   * probeIntervalMs, thresholdMs, stalls, maxStallMs, totalStallMs, schedulerDelays,
   * maxSchedulerDelayMs, episodes: { kind, startMs, endMs }[] }` in Unix milliseconds on the
   * native clock. Probes without it leave JS stalls unattributed. Returns an idempotent stop.
   */
  observeMainThread?(windowMs: number, report: (window: unknown) => void): () => void;
}
type GpuCapability = { status: "supported"; measure: GpuMeasure } | { status: UnavailableReason };
let probeLoader: (() => NativePerfProbe | undefined) | undefined;
/** The loaded probe; null when loading found no native module. Loaded on first use, once per install. */
let probe: NativePerfProbe | null | undefined;
let stopDisplay: (() => void) | undefined;
/** What the loaded probe said about GPU time; read once per load. */
let gpuCapability: GpuCapability | undefined;
let stopGpu: (() => void) | undefined;

function loadedProbe(): NativePerfProbe | null | undefined {
  if (probeLoader === undefined) return undefined;
  if (probe === undefined) {
    try {
      probe = probeLoader() ?? null;
    } catch {
      probe = null;
    }
  }
  return probe;
}
/** Why a native measure is missing on this host. */
const nativeGap = (): UnavailableReason =>
  probeLoader === undefined ? "noNativeProbe" : loadedProbe() === null ? "nativeModuleMissing" : "unsupportedRuntime";

/** The probe's GPU support, or why there is none. Anything unrecognised is not support. */
function gpuSupport(native: NativePerfProbe): GpuCapability {
  if (gpuCapability !== undefined) return gpuCapability;
  let value: unknown;
  try {
    value = typeof native.observeGpu === "function" ? native.gpuSupport?.() : undefined;
  } catch {
    // A failing read counts as an unsupported runtime.
  }
  const { status, measure } = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  gpuCapability =
    status === "supported" && oneOf(GPU_MEASURES, measure)
      ? { status, measure }
      : { status: status === "platformUnsupported" || status === "osTooOld" ? status : "unsupportedRuntime" };
  return gpuCapability;
}

/** Turns a native GPU window into a sample of the measure the probe declared, or undefined. */
function gpuSample(window: unknown, measure: GpuMeasure): PerfInput | undefined {
  if (typeof window !== "object" || window === null) return undefined;
  const { measure: reported, windowMs, frames, gpuMs, maxFrameGpuMs } = window as Record<string, unknown>;
  if (reported !== measure) return undefined;
  if (measure === "processGpuTime") return sanitizePerf({ kind: "gpu", source: "native", measure, windowMs, gpuMs });
  const total = amount(gpuMs);
  const frameCount = count(frames);
  if (total === undefined || frameCount === undefined || frameCount === 0) return undefined;
  return sanitizePerf({
    kind: "gpu",
    source: "native",
    measure,
    windowMs,
    frames: frameCount,
    meanMs: total / frameCount,
    maxMs: maxFrameGpuMs,
  });
}

/** Starts one native source; returns its stop, or undefined when it failed to start. */
function observeNative(
  start: (report: (window: unknown) => void) => (() => void) | void,
  toSample: (window: unknown) => PerfInput | undefined,
): (() => void) | undefined {
  let live = true;
  let stop: (() => void) | void;
  try {
    stop = start((window) => {
      // The platform may deliver a window already in flight when it stops.
      if (!live) return;
      const sample = toSample(window);
      if (sample !== undefined) recordPerf(sample);
    });
  } catch {
    return undefined;
  }
  return () => {
    live = false;
    stop?.();
  };
}

function release(stop: (() => void) | undefined) {
  try {
    stop?.();
  } catch {
    // A failing native stop leaves nothing for JS to release.
  }
}

/**
 * Display callbacks and GPU windows run only while someone observes and a probe is installed.
 * Stall detection also runs during the bounded cold start window, so startup evidence exists
 * before any inspector connects; it stops with the last observer once that window has closed.
 */
function syncDisplay() {
  syncStalls();
  const wanted = listeners.size > 0 && isDevelopment() && probeLoader !== undefined;
  if (!wanted) {
    const stops = [stopDisplay, stopGpu];
    stopDisplay = undefined;
    stopGpu = undefined;
    for (const stop of stops) release(stop);
    return;
  }
  const native = loadedProbe();
  if (native == null) return;
  stopDisplay ??= observeNative(
    (report) => native.observeDisplayCallbacks(PERF_DISPLAY_WINDOW_MS, report),
    (window) =>
      typeof window === "object" && window !== null
        ? sanitizePerf({ ...(window as object), kind: "frames", source: "native" })
        : undefined,
  );
  const gpu = gpuSupport(native);
  if (stopGpu === undefined && gpu.status === "supported")
    stopGpu = observeNative(
      (report) => native.observeGpu!(PERF_DISPLAY_WINDOW_MS, report),
      (window) => gpuSample(window, gpu.measure),
    );
}

/**
 * Lets a native module (telemetry's bridge) supply display callback timing and process memory.
 * `load` runs at most once, when first needed; returning undefined means the module is missing.
 * Returns an idempotent uninstall. A no-op in release builds.
 */
export function installNativePerfProbe(load: () => NativePerfProbe | undefined): () => void {
  if (!isDevelopment()) return () => {};
  uninstallProbe();
  probeLoader = load;
  syncDisplay();
  let installed = true;
  return () => {
    if (!installed) return;
    installed = false;
    if (probeLoader === load) uninstallProbe();
  };
}
function uninstallProbe() {
  probeLoader = undefined;
  syncDisplay();
  probe = undefined;
  gpuCapability = undefined;
}
// native — end

// stalls — begin
/** How often the JS stall detector's timer is due, and how late it must run to count as a stall. */
export const PERF_STALL_PROBE_MS = 50;
export const PERF_STALL_THRESHOLD_MS = 50;
/** Bounds: stalls kept per JS window, JS windows awaiting native coverage, native windows and episodes kept. */
const STALLS_PER_WINDOW = 32;
const PENDING_WINDOWS = 4;
const NATIVE_WINDOWS = 16;
const NATIVE_EPISODES = 16;
/** How long a JS window waits for native coverage before its stalls count as unobserved. */
const SETTLE_MS = 3 * PERF_DISPLAY_WINDOW_MS;

interface Span {
  start: number;
  end: number;
}
interface JsStall extends Span {
  phase: StallPhase;
}
interface JsWindow extends Span {
  stalls: JsStall[];
  /** Stalls past the per-window bound; counted, not attributed. */
  dropped: number;
}
interface NativeWindow extends Span {
  /** The platform kept fewer episodes than it counted, so a missing overlap proves nothing. */
  truncated: boolean;
  main: Span[];
  scheduler: Span[];
}

let jsDetector: ReturnType<typeof startJsStalls>;
let stopMainThread: (() => void) | undefined;
const pendingWindows: JsWindow[] = [];
const nativeWindows: NativeWindow[] = [];
/** Routers with a navigation in flight, tracked whether or not anyone observes. */
let pendingNavigations = 0;
let firstDrawn = false;

const stallPhase = (): StallPhase => (!firstDrawn ? "startup" : pendingNavigations > 0 ? "navigation" : "steady");
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/**
 * Runs a chained timer on the JS thread and counts each run at least `PERF_STALL_THRESHOLD_MS`
 * later than due. A late timer means the JS thread did not get to it: busy with other work, or
 * waiting on something it called. Returns undefined when this runtime has no timers.
 */
function startJsStalls() {
  const set = (globalThis as { setTimeout?: (run: () => void, ms: number) => unknown }).setTimeout;
  const clear = (globalThis as { clearTimeout?: (handle: unknown) => void }).clearTimeout;
  if (typeof set !== "function" || typeof clear !== "function") return undefined;
  let window: JsWindow = { start: Date.now(), end: 0, stalls: [], dropped: 0 };
  let due = window.start + PERF_STALL_PROBE_MS;
  let live = true;
  const flush = (at: number) => {
    const closed = window;
    window = { start: at, end: 0, stalls: [], dropped: 0 };
    closeJsWindow({ ...closed, end: at });
  };
  const tick = () => {
    if (!live) return;
    const at = Date.now();
    if (at - due >= PERF_STALL_THRESHOLD_MS) {
      if (window.stalls.length < STALLS_PER_WINDOW) window.stalls.push({ start: due, end: at, phase: stallPhase() });
      else window.dropped++;
    }
    if (at - window.start >= PERF_DISPLAY_WINDOW_MS) flush(at);
    else settle();
    if (!live) return;
    due = at + PERF_STALL_PROBE_MS;
    handle = set(tick, PERF_STALL_PROBE_MS);
  };
  let handle = set(tick, PERF_STALL_PROBE_MS);
  return {
    flush,
    stop() {
      if (!live) return;
      live = false;
      clear(handle);
      flush(Date.now());
    },
  };
}

function closeJsWindow(window: JsWindow) {
  if (window.stalls.length + window.dropped > 0) pendingWindows.push(window);
  // Bounded: the oldest is attributed with whatever coverage has arrived.
  while (pendingWindows.length > PENDING_WINDOWS) emitJsWindow(pendingWindows.shift()!);
  settle();
}

/** Attributes the JS windows native coverage has caught up with, or that waited long enough. */
function settle(force = false) {
  const at = Date.now();
  while (pendingWindows.length > 0) {
    const window = pendingWindows[0]!;
    const coveredTo = nativeWindows.at(-1)?.end ?? -Infinity;
    const waiting = stopMainThread !== undefined && coveredTo < window.end && at - window.end < SETTLE_MS;
    if (waiting && !force) return;
    pendingWindows.shift();
    emitJsWindow(window);
  }
}

const overlaps = (a: Span, b: Span) => a.start < b.end && a.end > b.start;
/** Whether consecutive native windows reach from the stall's start to its end. */
function covered(stall: Span, windows: readonly NativeWindow[]): boolean {
  let reach = stall.start;
  for (const window of windows) {
    if (window.end < reach) continue;
    // Never infer quiet time before the first native observation. Allow millisecond
    // rounding only when joining consecutive native windows.
    if (window.start > reach + (reach === stall.start ? 0 : 1)) return false;
    reach = window.end;
    if (reach >= stall.end) return true;
  }
  return false;
}
function attribute(stall: Span): StallAttribution {
  const windows = nativeWindows.filter((window) => window.end >= stall.start && window.start <= stall.end);
  if (windows.some((window) => window.main.some((episode) => overlaps(episode, stall)))) return "nativeMainOverlap";
  if (windows.some((window) => window.scheduler.some((episode) => overlaps(episode, stall))))
    return "nativeSchedulerOverlap";
  if (!covered(stall, windows) || windows.some((window) => window.truncated)) return "nativeUnobserved";
  return "noNativeStall";
}

function emitJsWindow(window: JsWindow) {
  const counts: Record<StallAttribution, number> = {
    nativeMainOverlap: 0,
    nativeSchedulerOverlap: 0,
    noNativeStall: 0,
    nativeUnobserved: window.dropped,
  };
  let longest: { stall: JsStall; attribution: StallAttribution } | undefined;
  let total = 0;
  for (const stall of window.stalls) {
    const attribution = attribute(stall);
    counts[attribution]++;
    const duration = stall.end - stall.start;
    total += duration;
    if (longest === undefined || duration > longest.stall.end - longest.stall.start) longest = { stall, attribution };
  }
  if (longest === undefined) return;
  recordPerf({
    kind: "stall",
    source: "js",
    thread: "js",
    windowMs: window.end - window.start,
    thresholdMs: PERF_STALL_THRESHOLD_MS,
    stalls: window.stalls.length + window.dropped,
    maxStallMs: longest.stall.end - longest.stall.start,
    totalStallMs: total,
    ...counts,
    longestAttribution: longest.attribution,
    longestPhase: longest.stall.phase,
  });
}

/** Reads a native watchdog window; anything malformed is ignored and leaves no coverage. */
function onNativeWindow(input: unknown) {
  if (typeof input !== "object" || input === null) return;
  const value = input as Record<string, unknown>;
  const { startMs, endMs, probeIntervalMs, episodes } = value;
  const stalls = count(value.stalls);
  const schedulerDelays = count(value.schedulerDelays);
  if (!finite(startMs) || !finite(endMs) || endMs < startMs || !Array.isArray(episodes)) return;
  if (stalls === undefined || schedulerDelays === undefined || !finite(probeIntervalMs) || probeIntervalMs <= 0) return;
  const main: Span[] = [];
  const scheduler: Span[] = [];
  for (const episode of episodes.slice(0, NATIVE_EPISODES)) {
    const { kind, startMs: start, endMs: end } = (episode ?? {}) as Record<string, unknown>;
    if (!finite(start) || !finite(end) || end < start) continue;
    if (kind === "mainThread") main.push({ start, end });
    else if (kind === "scheduler") scheduler.push({ start, end });
  }
  nativeWindows.push({
    start: startMs,
    end: endMs,
    truncated: main.length < stalls || scheduler.length < schedulerDelays,
    main,
    scheduler,
  });
  if (nativeWindows.length > NATIVE_WINDOWS) nativeWindows.shift();
  recordPerf({
    kind: "stall",
    source: "native",
    thread: "main",
    windowMs: endMs - startMs,
    probes: value.probes,
    thresholdMs: value.thresholdMs,
    stalls,
    maxStallMs: value.maxStallMs,
    totalStallMs: value.totalStallMs,
    schedulerDelays,
    maxSchedulerDelayMs: value.maxSchedulerDelayMs,
  } as PerfInput);
  settle();
}

/** Stall detection runs while observed or during cold start; the native half needs a probe with a watchdog. */
function syncStalls() {
  const wanted = isDevelopment() && (listeners.size > 0 || coldStart === "open");
  if (!wanted) {
    const stopJs = jsDetector?.stop.bind(jsDetector);
    const stopNative = stopMainThread;
    jsDetector = undefined;
    stopMainThread = undefined;
    // The JS detector flushes its partial window first, then everything pending is attributed.
    release(stopJs);
    release(stopNative);
    settle(true);
    nativeWindows.length = 0;
    return;
  }
  jsDetector ??= startJsStalls();
  if (probeLoader === undefined) {
    const stop = stopMainThread;
    stopMainThread = undefined;
    release(stop);
    return;
  }
  const native = loadedProbe();
  if (stopMainThread !== undefined || native == null || typeof native.observeMainThread !== "function") return;
  let live = true;
  try {
    const stop = native.observeMainThread(PERF_DISPLAY_WINDOW_MS, (window) => {
      // The platform may deliver a window already in flight when it stops.
      if (live) onNativeWindow(window);
    });
    stopMainThread = () => {
      live = false;
      stop?.();
    };
  } catch {
    // A failing start leaves JS stalls unattributed.
  }
}

/** Why stall detection, or its native half, is not running. */
function stallGaps(): PerfInput[] {
  const gaps: PerfInput[] = [];
  if (jsDetector === undefined)
    gaps.push({ kind: "unavailable", source: "js", metric: "jsStall", reason: "unsupportedRuntime" });
  if (stopMainThread === undefined)
    gaps.push({ kind: "unavailable", source: "native", metric: "mainThreadStall", reason: nativeGap() });
  return gaps;
}
// stalls — end

// cold start — begin
/** The cold start window closes this long after the first draw, and never later than the cap after opening. */
export const PERF_COLD_START_SETTLE_MS = 2_000;
export const PERF_COLD_START_MAX_MS = 20_000;
/** At most this many cold start samples (package timings, stalls) are kept for late observers. */
export const PERF_EARLY_MAX = 64;
let coldStart: "pending" | "open" | "closed" = "pending";
let coldStartDeadline = 0;
let coldStartTimer: unknown;

function scheduleColdStartEnd(delayMs: number) {
  const set = (globalThis as { setTimeout?: (run: () => void, ms: number) => unknown }).setTimeout;
  const clear = (globalThis as { clearTimeout?: (handle: unknown) => void }).clearTimeout;
  if (typeof set !== "function" || typeof clear !== "function") return;
  if (coldStartTimer !== undefined) clear(coldStartTimer);
  coldStartTimer = set(endColdStart, Math.max(0, delayMs));
}

/**
 * Opens the cold start window: stall detection runs and package timings and stalls are kept, up
 * to `PERF_EARLY_MAX`, for observers that connect later. Opens once per process; a no-op in release.
 */
export function beginColdStart(): void {
  if (!isDevelopment() || coldStart !== "pending") return;
  coldStart = "open";
  coldStartDeadline = Date.now() + PERF_COLD_START_MAX_MS;
  scheduleColdStartEnd(PERF_COLD_START_MAX_MS);
  syncDisplay();
}

function endColdStart() {
  if (coldStart !== "open") return;
  const clear = (globalThis as { clearTimeout?: (handle: unknown) => void }).clearTimeout;
  if (coldStartTimer !== undefined) clear?.(coldStartTimer);
  coldStartTimer = undefined;
  // Include the partial JS window before closing the replay buffer.
  jsDetector?.flush(Date.now());
  settle(true);
  for (const gap of stallGaps()) recordPerf(gap);
  coldStart = "closed";
  syncDisplay();
}

function noteFirstDraw() {
  firstDrawn = true;
  if (coldStart === "open") scheduleColdStartEnd(Math.min(PERF_COLD_START_SETTLE_MS, coldStartDeadline - Date.now()));
}

/** Whether `input` belongs to the bounded cold start record. */
const isEarly = (input: PerfInput) =>
  coldStart === "open" &&
  (input.kind === "package" ||
    input.kind === "stall" ||
    (input.kind === "unavailable" && (input.metric === "jsStall" || input.metric === "mainThreadStall")));
// cold start — end

// packages — begin
let lastRegistration: number | undefined;
/** Records that a package's extension was defined. Opens the cold start window on first use. */
export function recordPackageRegistration(name: string): void {
  if (!isDevelopment()) return;
  beginColdStart();
  const atMs = Math.max(0, now() - bundleStart);
  recordPerf({
    kind: "package",
    source: "js",
    package: perfPackage(name),
    phase: "register",
    atMs,
    sincePreviousMs: Math.max(0, atMs - (lastRegistration ?? 0)),
  });
  lastRegistration = atMs;
}

/** Runs a package's synchronous `bootstrap` or `connect` hook and records how long it took. */
export function timePackageInit<T>(name: string, phase: "bootstrap" | "connect", run: () => T): T {
  if (!isDevelopment()) return run();
  const start = now();
  try {
    return run();
  } finally {
    recordPerf({ kind: "package", source: "js", package: perfPackage(name), phase, durationMs: now() - start });
  }
}
// packages — end

/** Whether a consumer is observing; probes skip their timing work otherwise. */
export const perfActive = () => listeners.size > 0 && isDevelopment();

/** Records a sample for the current observers. A no-op in release builds and while nobody observes. */
export function recordPerf(input: PerfInput): void {
  if (!isDevelopment()) return;
  const isStartup = input.kind === "startup" || (input.kind === "unavailable" && input.metric === "processStart");
  const keep = !isStartup && isEarly(input);
  if (!isStartup && !keep && listeners.size === 0) return;
  const clean = sanitizePerf(input);
  if (clean === undefined) return;
  const sample = { ...clean, id: ++nextId, at: Date.now() } as PerfSample;
  if (isStartup) startup.set(sample.kind === "startup" ? `${sample.source}:${sample.mark}` : "processStart", sample);
  else if (keep && early.length < PERF_EARLY_MAX) early.push(sample);
  else if (keep) earlyDropped++;
  for (const listener of listeners) {
    try {
      listener(sample);
    } catch {
      // One observer's failure never stops the others or the probe.
    }
  }
}

/**
 * Observes development samples: first the startup marks recorded so far, then live ones. Returns
 * an idempotent function that stops; probes go dormant once the last observer stops.
 */
export function observePerf(listener: (sample: PerfSample) => void): () => void {
  if (!isDevelopment()) return () => {};
  const own = (sample: PerfSample) => listener(sample);
  listeners.add(own);
  syncDisplay();
  for (const sample of [...startup.values(), ...early].sort((a, b) => a.id - b.id)) {
    try {
      own(sample);
    } catch {
      // As in recordPerf.
    }
  }
  return () => {
    listeners.delete(own);
    syncDisplay();
  };
}

/** How many cold start samples were not kept because the bound was reached. */
export const perfEarlyDropped = () => earlyDropped;

/** Forgets the recorded startup marks, cold start record, observers and native probe. For tests. */
export function resetPerf(): void {
  listeners.clear();
  startup.clear();
  early.length = 0;
  earlyDropped = 0;
  const clear = (globalThis as { clearTimeout?: (handle: unknown) => void }).clearTimeout;
  if (coldStartTimer !== undefined) clear?.(coldStartTimer);
  coldStartTimer = undefined;
  coldStart = "pending";
  uninstallProbe();
  pendingWindows.length = 0;
  nativeWindows.length = 0;
  pendingNavigations = 0;
  firstDrawn = false;
  lastRegistration = undefined;
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
export { now as perfNow };

// startup — begin
const bundleStart = /* @__PURE__ */ now();
/** Records a JS startup mark relative to when flyck's modules evaluated. */
export function recordStartupMark(mark: "bundleLoad" | "splash" | "firstDraw"): void {
  if (!isDevelopment()) return;
  recordPerf({ kind: "startup", source: "js", mark, durationMs: Math.max(0, now() - bundleStart) });
  if (mark === "firstDraw") noteFirstDraw();
}
// startup — end

// render — begin
/** A React `<Profiler onRender>` for flyck's root, reporting JS commit time (not displayed frames). */
export function recordRootRender(_id: string, phase: RenderPhase, actualMs: number, baseMs: number): void {
  if (!perfActive()) return;
  recordPerf({ kind: "render", source: "js", label: "root", phase, actualMs, baseMs });
}
// render — end

// navigation — begin
type NavigationMatch = Pick<AnyRouteMatch, "routeId" | "status"> | { routeId: string; status: string };
interface NavigationRouter {
  state: { matches: readonly NavigationMatch[] };
  subscribe(event: "onBeforeNavigate" | "onResolved", listener: (event: any) => void): () => void;
}
const outcomeOf = (matches: readonly NavigationMatch[], redirected: boolean): NavigationOutcome => {
  if (matches.some((match) => match.status === "error")) return "error";
  if (matches.some((match) => match.status === "notFound" || (match as { _notFound?: boolean })._notFound === true))
    return "notFound";
  return redirected ? "redirect" : "resolved";
};
/**
 * Times each navigation of `router` from start to resolution. A navigation replaced by a newer one
 * before resolving, or still running at dispose, ends as `cancelled`; a redirect's follow-up joins
 * the navigation that caused it. Returns an idempotent function that stops.
 */
export function profileNavigations(router: NavigationRouter): () => void {
  if (!isDevelopment()) return () => {};
  let current: { start: number; redirected: boolean; routeId: string } | undefined;
  // Stall phases need to know a navigation is in flight even while nobody observes.
  let navigating = false;
  const settled = () => {
    if (!navigating) return;
    navigating = false;
    pendingNavigations--;
  };
  const end = (outcome: NavigationOutcome, routeId: string) => {
    const started = current;
    current = undefined;
    if (started !== undefined)
      recordPerf({ kind: "navigation", source: "js", routeId, outcome, durationMs: now() - started.start });
  };
  const stopStart = router.subscribe("onBeforeNavigate", ({ toLocation }) => {
    if (!navigating) {
      navigating = true;
      pendingNavigations++;
    }
    if (!perfActive()) {
      current = undefined;
      return;
    }
    const state: unknown = toLocation?.state;
    const redirect = typeof state === "object" && state !== null && isRedirectState(state);
    if (current !== undefined && redirect) {
      current.redirected = true;
      return;
    }
    if (current !== undefined) end("cancelled", current.routeId);
    current = { start: now(), redirected: false, routeId: "(pending)" };
  });
  const stopEnd = router.subscribe("onResolved", () => {
    settled();
    if (current === undefined) return;
    const matches = router.state.matches;
    end(outcomeOf(matches, current.redirected), matches.at(-1)?.routeId ?? "(unknown)");
  });
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    stopStart();
    stopEnd();
    settled();
    if (current !== undefined) end("cancelled", current.routeId);
  };
}
// navigation — end

// network — begin
type Fetch = (input: any, init?: any) => Promise<any>;
const methodOf = (input: unknown, init: { method?: unknown } | undefined): HttpMethod => {
  const raw =
    init?.method ?? (typeof input === "object" && input !== null ? (input as { method?: unknown }).method : "GET");
  const method = typeof raw === "string" ? raw.toUpperCase() : "GET";
  return oneOf(METHODS, method) ? method : "OTHER";
};
const isAbort = (error: unknown) => (error as { name?: unknown } | null)?.name === "AbortError";
/** Wraps `fetch` so each request reports its method, outcome, status and timing, never its URL or body. */
export function profileFetch<F extends Fetch>(fetchImpl: F): F {
  const profiled = function (this: unknown, input: unknown, init?: { method?: unknown }) {
    if (!perfActive()) return fetchImpl.call(this, input, init);
    const method = methodOf(input, init);
    const start = now();
    return fetchImpl.call(this, input, init).then(
      (response: { ok?: unknown; status?: unknown }) => {
        recordPerf({
          kind: "network",
          source: "js",
          method,
          outcome: response?.ok === true ? "ok" : "httpError",
          status: typeof response?.status === "number" ? response.status : undefined,
          durationMs: now() - start,
        });
        return response;
      },
      (error: unknown) => {
        const outcome = isAbort(error) ? "aborted" : "failed";
        recordPerf({ kind: "network", source: "js", method, outcome, durationMs: now() - start });
        throw error;
      },
    );
  };
  return profiled as F;
}
let fetchInstall: { target: { fetch?: Fetch }; original: Fetch; wrapped: Fetch; users: number } | undefined;
/**
 * Profiles the global `fetch` while at least one caller holds the returned release. Releasing the
 * last restores the original, unless something replaced the wrapper since, which is left alone.
 */
export function installFetchProfiler(target: { fetch?: Fetch } = globalThis as { fetch?: Fetch }): () => void {
  if (!isDevelopment() || typeof target.fetch !== "function") return () => {};
  if (fetchInstall === undefined || fetchInstall.target !== target) {
    const original = target.fetch;
    const wrapped = profileFetch(original);
    target.fetch = wrapped;
    fetchInstall = { target, original, wrapped, users: 0 };
  }
  const install = fetchInstall;
  install.users++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--install.users > 0) return;
    if (install.target.fetch === install.wrapped) install.target.fetch = install.original;
    if (fetchInstall === install) fetchInstall = undefined;
  };
}
// network — end

// memory — begin
/**
 * Samples what this host can measure about memory: Hermes's JS heap, and process memory from the
 * native probe when one is installed. Display callback timing and GPU time are reported by the probe
 * on their own while observed. Measurements the host lacks are reported as unavailable rather than
 * estimated, with the reason.
 */
function sampleMetrics(
  runtime: unknown = (globalThis as { HermesInternal?: unknown }).HermesInternal,
  /** Whether to report the measurements this host lacks; periodic samples skip them after the first. */
  reportUnavailable = true,
) {
  if (!perfActive()) return;
  const stats = (
    runtime as { getInstrumentedStats?: () => Record<string, unknown> } | undefined
  )?.getInstrumentedStats?.();
  const heap = stats?.js_heapSize;
  if (typeof heap === "number") recordPerf({ kind: "memory", source: "js", metric: "jsHeap", bytes: heap });
  else if (reportUnavailable)
    recordPerf({ kind: "unavailable", source: "js", metric: "jsHeap", reason: "unsupportedRuntime" });
  let memory: PerfInput | undefined;
  try {
    const value = loadedProbe()?.processMemory() as { bytes?: unknown; measure?: unknown } | undefined;
    if (typeof value === "object" && value !== null)
      memory = sanitizePerf({ kind: "memory", source: "native", metric: value.measure, bytes: value.bytes });
  } catch {
    // A failing native read counts as unsupported.
  }
  if (memory !== undefined) recordPerf(memory);
  else if (reportUnavailable)
    recordPerf({ kind: "unavailable", source: "native", metric: "processMemory", reason: nativeGap() });
  if (!reportUnavailable) return;
  if (stopDisplay === undefined)
    recordPerf({ kind: "unavailable", source: "native", metric: "frameTime", reason: nativeGap() });
  const native = loadedProbe();
  if (stopGpu === undefined) {
    const gpu = native == null ? undefined : gpuSupport(native);
    const reason = gpu === undefined || gpu.status === "supported" ? nativeGap() : gpu.status;
    recordPerf({ kind: "unavailable", source: "native", metric: "gpuTime", reason });
  }
  // These window-level probes do not own the compositor surface or individual drawables.
  recordPerf({
    kind: "unavailable",
    source: "native",
    metric: "presentTime",
    reason: native == null ? nativeGap() : "platformUnsupported",
  });
  for (const gap of stallGaps()) recordPerf(gap);
}

/** Register the optional telemetry bridge through the kit’s existing runtime sampler. */
export const sampleRuntimeMetrics = /* @__PURE__ */ Object.assign(sampleMetrics, { installNativePerfProbe });
// memory — end
