import type { AnyFlyck } from "flyck";
import { installFetchProfiler, isDevelopment, observePerf, type PerfSample } from "flyck/kit";
import type { TimelineEvent } from "./protocol";
import { recordTimeline } from "./timeline";

export interface CorrelationSpan {
  readonly id: number;
  readonly kind: TimelineEvent["kind"] | "navigation" | "network" | "query" | "render" | "frames";
  readonly startMs: number;
  readonly endMs: number;
}

export interface CorrelatedTimeline {
  snapshot(): readonly CorrelationSpan[];
  /** Inclusive time overlap only. No causal relationship is established. */
  inferredOverlaps(id: number): readonly CorrelationSpan[];
  stop(): void;
}

// One process per buffer. Negative ids keep router events distinct from kit sequence numbers.
export function createCorrelationBuffer(capacity: number) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1024) throw new RangeError("Expected capacity 1–1024");
  const spans = new Map<number, CorrelationSpan>();
  let eventId = 0;
  function add(id: number, kind: CorrelationSpan["kind"], startMs: number, endMs: number) {
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs < startMs || spans.has(id)) return;
    spans.set(id, Object.freeze({ id, kind, startMs, endMs }));
    if (spans.size > capacity) spans.delete(spans.keys().next().value!);
  }
  const snapshot = () => [...spans.values()];
  return {
    snapshot,
    inferredOverlaps: (id: number) => {
      const target = spans.get(id);
      if (!target) return [];
      return snapshot().filter((s) => s.id !== id && s.startMs <= target.endMs && target.startMs <= s.endMs);
    },
    event: ({ kind, at, durationMs }: TimelineEvent) => {
      if (kind === "navigate" || kind === "redirect" || kind === "notFound") add(--eventId, kind, at, at + durationMs);
    },
    sample: (sample: PerfSample) => {
      const { id, kind, at } = sample;
      if (!Number.isSafeInteger(id) || id < 0) return;
      switch (kind) {
        case "navigation":
        case "network":
        case "query":
          add(id, kind, at - sample.durationMs, at);
          break;
        case "render":
          add(id, kind, at - sample.actualMs, at);
          break;
        case "frames":
          add(id, kind, at - sample.windowMs, at);
          break;
      }
    },
    clear: () => spans.clear(),
  };
}

/** Observe this router and the process-wide kit stream without opening a DevTools socket. */
export function observeCorrelations(router: AnyFlyck, capacity = 256): CorrelatedTimeline {
  if (!isDevelopment()) return { snapshot: () => [], inferredOverlaps: () => [], stop() {} };
  const buffer = createCorrelationBuffer(capacity);
  const stopTimeline = recordTimeline(router, buffer.event);
  const stopPerf = observePerf(buffer.sample);
  const releaseFetch = installFetchProfiler();
  let stopped = false;
  return {
    snapshot: buffer.snapshot,
    inferredOverlaps: buffer.inferredOverlaps,
    stop() {
      if (stopped) return;
      stopped = true;
      stopTimeline();
      stopPerf();
      releaseFetch();
      buffer.clear();
    },
  };
}
