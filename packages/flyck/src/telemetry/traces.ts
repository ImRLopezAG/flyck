import type { NavigationSpan } from "./events";

import { randomId } from "../state/randomId";
export { randomId } from "../state/randomId";

export interface NavigationTrace {
  traceId: string;
  rootId: string;
  started: number;
  routeId: string;
  sampled: boolean;
  spans: NavigationSpan[];
}

export function navigationTrace(routeId: string, sampleRate: number): NavigationTrace {
  return {
    traceId: randomId(16),
    rootId: randomId(8),
    started: Date.now(),
    routeId,
    sampled: Math.random() < sampleRate,
    spans: [],
  };
}

export function phase(
  trace: NavigationTrace,
  name: string,
  startTime: number,
  endTime = Date.now(),
  error = false,
  attributes = {},
) {
  trace.spans.push({
    traceId: trace.traceId,
    spanId: randomId(8),
    parentSpanId: trace.rootId,
    name,
    startTime,
    endTime,
    attributes,
    status: { code: error ? "ERROR" : "OK" },
  });
}
