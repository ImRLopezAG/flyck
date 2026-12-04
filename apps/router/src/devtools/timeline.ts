import { isRedirectState } from "../history/outletHistory";
import { observeMiddleware, type MiddlewareTiming } from "../middleware/compose";
import { isNotFound } from "../router/context";
import type { AnyNitroRouter } from "../router/createRouter";
import type { TimelineEvent } from "./protocol";

const sourceOf = (state: unknown) => {
  const source = (state as { source?: unknown } | undefined)?.source;
  return typeof source === "string" ? source : undefined;
};

/**
 * Reports each navigation of `router` to `emit` once it resolves: where it went, from where,
 * the URL source, how long it took, and the middleware that ran, including a redirect's.
 * Returns a function that stops.
 */
export function recordTimeline(router: AnyNitroRouter, emit: (event: TimelineEvent) => void): () => void {
  let current:
    | { at: number; from: string | undefined; source: string | undefined; middleware: MiddlewareTiming[] }
    | undefined;
  const stopMiddleware = observeMiddleware((timing) => current?.middleware.push(timing));
  const stopStart = router.subscribe("onBeforeNavigate", ({ toLocation }) => {
    // A redirect starts a second navigation; the event spans both, with the first one's source.
    current ??= {
      at: Date.now(),
      from: router.state.resolvedLocation?.href,
      source: sourceOf(toLocation.state),
      middleware: [],
    };
  });
  const stopEnd = router.subscribe("onResolved", ({ toLocation }) => {
    const started = current;
    current = undefined;
    if (started === undefined) return;
    const missing = router.state.matches.some((match) => isNotFound(match as never));
    emit({
      at: started.at,
      kind: isRedirectState(toLocation.state) ? "redirect" : missing ? "notFound" : "navigate",
      from: started.from,
      to: toLocation.href,
      source: started.source,
      durationMs: Date.now() - started.at,
      middleware: started.middleware,
    });
  });
  return () => {
    stopMiddleware();
    stopStart();
    stopEnd();
  };
}
