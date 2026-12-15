// Pure helpers for the development profiling stream, shared by the app client and the panel page.
// The panel is bundled for the browser from source, so this module imports types only.
import type { PerfSample } from "flyck/kit";

/** Samples a window keeps while the bus is unreachable; the oldest are dropped first. */
export const PERF_BACKLOG_CAPACITY = 256;
/** How long the client gathers samples before sending them as one message. */
export const PERF_BATCH_MS = 250;
/** Samples in one bus message. */
export const PERF_MAX_BATCH = 100;
/** How often a connected window samples its JS heap and process memory. */
export const PERF_MEMORY_INTERVAL_MS = 5000;
/**
 * A JS render longer than this is counted as slow. It is JS-thread time, not a displayed frame;
 * missed refreshes show in the native display callback summary instead.
 */
export const SLOW_JS_RENDER_MS = 16;

/** A bounded FIFO that counts what it had to drop. */
export interface PerfBuffer {
  push(sample: PerfSample): void;
  /** Removes and returns up to `max` of the oldest samples. */
  take(max: number): PerfSample[];
  /** Samples dropped since the last `takeDropped`. */
  takeDropped(): number;
  readonly size: number;
  clear(): void;
}

export function createPerfBuffer(capacity = PERF_BACKLOG_CAPACITY): PerfBuffer {
  if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError("capacity must be a positive integer");
  let samples: PerfSample[] = [];
  let dropped = 0;
  return {
    push(sample) {
      samples.push(sample);
      if (samples.length > capacity) {
        samples.splice(0, samples.length - capacity);
        dropped++;
      }
    },
    take(max) {
      return samples.splice(0, Math.max(0, max));
    },
    takeDropped() {
      const count = dropped;
      dropped = 0;
      return count;
    },
    get size() {
      return samples.length;
    },
    clear() {
      samples = [];
      dropped = 0;
    },
  };
}

/** Count and nearest-rank percentiles of one kind's durations, in milliseconds. */
export interface PerfStat {
  count: number;
  p50: number;
  p95: number;
  max: number;
  /** How many ended in each outcome, such as `ok`, `error`, `aborted` or `cancelled`. */
  outcomes: Record<string, number>;
}

export interface PerfSummary {
  /** JS render time of flyck's root; `slow` counts commits over SLOW_JS_RENDER_MS. */
  render: PerfStat & { slow: number };
  navigation: PerfStat;
  network: PerfStat;
  query: PerfStat;
  /** Latest startup marks: `js:` since the bundle evaluated, `native:` from process start. */
  startup: Record<string, number>;
  packages: Record<string, number>;
  stalls: {
    js: number;
    main: number;
    schedulerDelays: number;
    longestJsMs: number;
    longestMainMs: number;
    attribution?: string;
  };
  /** The latest Hermes JS heap size, when the runtime reports it. Not process memory. */
  jsHeapBytes: number | undefined;
  /** The latest native process memory and what the platform measured. */
  processMemory: { bytes: number; measure: "physFootprint" | "residentSetSize" } | undefined;
  /**
   * Native display callback windows combined: intervals between vsync timestamps of consecutive
   * main-thread display callbacks. `late` counts intervals over 1.5 times the expected one.
   */
  display:
    | {
        windows: number;
        intervals: number;
        expectedIntervalMs: number;
        meanIntervalMs: number;
        maxIntervalMs: number;
        late: number;
      }
    | undefined;
  /**
   * Native GPU windows combined, apart from display callbacks. `frameGpuDuration` (Android) averages
   * per-frame GPU time weighted by frames; `processGpuTime` (iOS) sums the GPU time charged to the
   * process over `windowMs`, which excludes the system compositor.
   */
  gpu:
    | { measure: "frameGpuDuration"; windows: number; frames: number; meanMs: number; maxMs: number }
    | { measure: "processGpuTime"; windows: number; windowMs: number; gpuMs: number }
    | undefined;
  /** What this host cannot measure, as `source:metric (reason)`. */
  unavailable: string[];
  /** Samples a window dropped while its backlog was full. */
  dropped: number;
}

const percentile = (sorted: readonly number[], p: number) =>
  sorted.length === 0 ? 0 : sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))]!;

function stat(entries: readonly { durationMs: number; outcome: string }[]): PerfStat {
  const sorted = entries.map((entry) => entry.durationMs).sort((a, b) => a - b);
  const outcomes: Record<string, number> = {};
  for (const entry of entries) outcomes[entry.outcome] = (outcomes[entry.outcome] ?? 0) + 1;
  return {
    count: sorted.length,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    max: sorted.at(-1) ?? 0,
    outcomes,
  };
}

type PanelFields<T> = T extends { kind: "stall" }
  ? Pick<
      T,
      Extract<
        keyof T,
        | "kind"
        | "source"
        | "id"
        | "at"
        | "stalls"
        | "maxStallMs"
        | "schedulerDelays"
        | "longestPhase"
        | "longestAttribution"
      >
    >
  : T extends PerfSample
    ? T extends { kind: "gpu" }
      ? T
      : Omit<T, "routeId" | "method" | "status" | "label" | "baseMs" | "operation" | "waitMs" | "rows" | "windowMs">
    : never;
export type PanelSample = PanelFields<PerfSample>;

/** Typed numeric summaries of a window's samples, for the Performance panel. */
export function summarizePerf(samples: readonly PanelSample[], dropped = 0): PerfSummary {
  const renders: { durationMs: number; outcome: string }[] = [];
  const navigations: { durationMs: number; outcome: string }[] = [];
  const network: { durationMs: number; outcome: string }[] = [];
  const queries: { durationMs: number; outcome: string }[] = [];
  const startup: Record<string, number> = {};
  const packages: Record<string, number> = {};
  const stalls: PerfSummary["stalls"] = { js: 0, main: 0, schedulerDelays: 0, longestJsMs: 0, longestMainMs: 0 };
  const unavailable = new Set<string>();
  let jsHeapBytes: number | undefined;
  let processMemory: PerfSummary["processMemory"];
  let display: PerfSummary["display"];
  let intervalTotal = 0;
  let gpu: PerfSummary["gpu"];
  let gpuTotal = 0;
  for (const sample of samples) {
    switch (sample.kind) {
      case "package":
        packages[`${sample.package} ${sample.phase === "register" ? "registered at" : sample.phase}`] =
          sample.phase === "register" ? sample.atMs : sample.durationMs;
        break;
      case "stall":
        if (sample.source === "native") {
          stalls.main += sample.stalls;
          stalls.schedulerDelays += sample.schedulerDelays;
          stalls.longestMainMs = Math.max(stalls.longestMainMs, sample.maxStallMs);
        } else {
          stalls.js += sample.stalls;
          if (sample.maxStallMs >= stalls.longestJsMs) {
            stalls.longestJsMs = sample.maxStallMs;
            stalls.attribution = `${sample.longestPhase}, ${sample.longestAttribution}`;
          }
        }
        break;
      case "render":
        renders.push({ durationMs: sample.actualMs, outcome: sample.phase });
        break;
      case "navigation":
        navigations.push(sample);
        break;
      case "network":
        network.push(sample);
        break;
      case "query":
        queries.push(sample);
        break;
      case "startup":
        startup[`${sample.source}:${sample.mark}`] = sample.durationMs;
        break;
      case "memory":
        if (sample.metric === "jsHeap") jsHeapBytes = sample.bytes;
        else processMemory = { bytes: sample.bytes, measure: sample.metric };
        break;
      case "frames":
        display ??= { windows: 0, intervals: 0, expectedIntervalMs: 0, meanIntervalMs: 0, maxIntervalMs: 0, late: 0 };
        display.windows++;
        display.intervals += sample.intervals;
        display.expectedIntervalMs = sample.expectedIntervalMs;
        display.maxIntervalMs = Math.max(display.maxIntervalMs, sample.maxIntervalMs);
        display.late += sample.lateIntervals;
        intervalTotal += sample.meanIntervalMs * sample.intervals;
        break;
      case "gpu":
        // A device reports one measure; should it change, the latest measure wins.
        if (sample.measure === "frameGpuDuration") {
          if (gpu?.measure !== "frameGpuDuration") {
            gpu = { measure: "frameGpuDuration", windows: 0, frames: 0, meanMs: 0, maxMs: 0 };
            gpuTotal = 0;
          }
          gpu.windows++;
          gpu.frames += sample.frames;
          gpu.maxMs = Math.max(gpu.maxMs, sample.maxMs);
          gpuTotal += sample.meanMs * sample.frames;
        } else {
          if (gpu?.measure !== "processGpuTime") gpu = { measure: "processGpuTime", windows: 0, windowMs: 0, gpuMs: 0 };
          gpu.windows++;
          gpu.windowMs += sample.windowMs;
          gpu.gpuMs += sample.gpuMs;
        }
        break;
      case "unavailable":
        unavailable.add(`${sample.source}:${sample.metric} (${sample.reason})`);
        break;
    }
  }
  return {
    render: { ...stat(renders), slow: renders.filter((render) => render.durationMs > SLOW_JS_RENDER_MS).length },
    navigation: stat(navigations),
    network: stat(network),
    query: stat(queries),
    startup,
    packages,
    stalls,
    jsHeapBytes,
    processMemory,
    display: display === undefined ? undefined : { ...display, meanIntervalMs: intervalTotal / display.intervals },
    gpu: gpu?.measure === "frameGpuDuration" ? { ...gpu, meanMs: gpuTotal / gpu.frames } : gpu,
    unavailable: [...unavailable].sort(),
    dropped,
  };
}

// Keep the browser allowlist exhaustive without loading native code.
type PackageName = Extract<PerfSample, { kind: "package" }>["package"];
const knownPackages = {
  "flyck:splash": true,
  "flyck:capabilities": true,
  "@flyck/activity": true,
  "@flyck/auth": true,
  "@flyck/camera": true,
  "@flyck/db": true,
  "@flyck/device": true,
  "@flyck/devtools": true,
  "@flyck/env": true,
  "@flyck/flags": true,
  "@flyck/forms": true,
  "@flyck/i18n": true,
  "@flyck/image": true,
  "@flyck/list": true,
  "@flyck/notifications": true,
  "@flyck/permissions": true,
  "@flyck/purchases": true,
  "@flyck/share": true,
  "@flyck/splash": true,
  "@flyck/spotlight": true,
  "@flyck/style": true,
  "@flyck/tasks": true,
  "@flyck/telemetry": true,
  "@flyck/ui": true,
  "@flyck/updates": true,
  "@flyck/video": true,
  "(other)": true,
} satisfies Record<PackageName, true>;
const stallPhases = new Set(["startup", "navigation", "steady"]);
const attributions = new Set(["nativeMainOverlap", "nativeSchedulerOverlap", "noNativeStall", "nativeUnobserved"]);

// The bus receives untyped JSON. Only relay fields used by the panel, with closed labels.
// The plugin runs in Bun, so it cannot import the app's native flyck/kit runtime.
export function panelSample(input: unknown) {
  if (!input || typeof input !== "object") return;
  const value = input as Record<string, unknown>;
  const { id, at, kind, source, durationMs, outcome, phase, actualMs, mark, metric, reason, bytes, measure } = value;
  const valid = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
  const whole = (n: unknown): n is number => valid(n) && Number.isSafeInteger(n);
  if (!valid(id) || !valid(at) || (source !== "js" && source !== "native")) return;
  const base = { id, at, kind, source };
  switch (kind) {
    case "package": {
      const { atMs, sincePreviousMs } = value;
      if (source !== "js" || typeof value.package !== "string" || !Object.hasOwn(knownPackages, value.package)) break;
      if (phase === "register" && valid(atMs) && valid(sincePreviousMs))
        return { ...base, package: value.package, phase, atMs, sincePreviousMs };
      if ((phase === "bootstrap" || phase === "connect") && valid(durationMs))
        return { ...base, package: value.package, phase, durationMs };
      break;
    }
    case "stall": {
      const { thread, stalls, maxStallMs, schedulerDelays, longestPhase, longestAttribution } = value;
      if (!whole(stalls) || !valid(maxStallMs)) break;
      if (source === "native" && thread === "main" && whole(schedulerDelays) && stalls + schedulerDelays > 0)
        return { ...base, stalls, maxStallMs, schedulerDelays };
      if (
        source === "js" &&
        thread === "js" &&
        stalls > 0 &&
        typeof longestPhase === "string" &&
        stallPhases.has(longestPhase) &&
        typeof longestAttribution === "string" &&
        attributions.has(longestAttribution)
      )
        return { ...base, stalls, maxStallMs, longestPhase, longestAttribution };
      break;
    }
    case "render":
      if (valid(actualMs) && (phase === "mount" || phase === "update" || phase === "nested-update"))
        return { ...base, actualMs, phase };
      break;
    case "navigation":
    case "query":
    case "network":
      if (
        valid(durationMs) &&
        typeof outcome === "string" &&
        ["ok", "error", "cancelled", "resolved", "redirect", "notFound", "httpError", "aborted", "failed"].includes(
          outcome,
        )
      )
        return { ...base, durationMs, outcome };
      break;
    case "startup":
      if (
        valid(durationMs) &&
        typeof mark === "string" &&
        ["bundleLoad", "splash", "firstDraw", "processToFirstDraw"].includes(mark)
      )
        return { ...base, mark, durationMs };
      break;
    case "memory":
      if (!whole(bytes)) break;
      if (source === "js" && metric === "jsHeap") return { ...base, metric, bytes };
      if (source === "native" && (metric === "physFootprint" || metric === "residentSetSize"))
        return { ...base, metric, bytes };
      break;
    case "frames": {
      const { intervals, lateIntervals, expectedIntervalMs, meanIntervalMs, maxIntervalMs } = value;
      if (
        source === "native" &&
        whole(intervals) &&
        intervals > 0 &&
        whole(lateIntervals) &&
        lateIntervals <= intervals &&
        valid(expectedIntervalMs) &&
        valid(meanIntervalMs) &&
        valid(maxIntervalMs) &&
        maxIntervalMs >= meanIntervalMs
      )
        return { ...base, intervals, lateIntervals, expectedIntervalMs, meanIntervalMs, maxIntervalMs };
      break;
    }
    case "gpu": {
      const { windowMs, frames, meanMs, maxMs, gpuMs } = value;
      if (source !== "native" || !valid(windowMs)) break;
      if (measure === "processGpuTime" && valid(gpuMs)) return { ...base, measure, windowMs, gpuMs };
      if (
        measure === "frameGpuDuration" &&
        whole(frames) &&
        frames > 0 &&
        valid(meanMs) &&
        valid(maxMs) &&
        maxMs >= meanMs
      )
        return { ...base, measure, windowMs, frames, meanMs, maxMs };
      break;
    }
    case "unavailable":
      if (
        typeof metric === "string" &&
        [
          "frameTime",
          "gpuTime",
          "presentTime",
          "processMemory",
          "jsHeap",
          "processStart",
          "mainThreadStall",
          "jsStall",
        ].includes(metric) &&
        typeof reason === "string" &&
        ["noNativeProbe", "unsupportedRuntime", "nativeModuleMissing", "platformUnsupported", "osTooOld"].includes(
          reason,
        )
      )
        return { ...base, metric, reason };
  }
}
