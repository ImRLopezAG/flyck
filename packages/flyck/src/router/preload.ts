import type { AnyRouter } from "@tanstack/router-core";
import { warmRoute } from "./warm";

/** How a `Link` preloads its target: on press-in (`intent`), when it shows (`viewport`), or not. */
export type LinkPreload = "intent" | "viewport" | "render" | false | undefined;

/** The link's own `preload`, else the router's `defaultPreload`. */
export function preloadModeOf(router: AnyRouter, preload: unknown): LinkPreload {
  const mode = preload ?? (router.options as { defaultPreload?: unknown }).defaultPreload;
  return mode === "intent" || mode === "viewport" || mode === "render" ? mode : false;
}

/** Speculation is lossy. Never queue stale cells behind slow loaders. */
export function createPredictions(router: AnyRouter, active: () => boolean) {
  const running = new Set<string>();
  let stopped = false;
  let paused = false;

  function trim() {
    // Only retire settled speculative entries, never an active route or loader lane.
    const cached = [...router._cache.values()].filter((match) => match.preload);
    if (cached.length <= 16) return;
    const expired = new Set(cached.sort((a, b) => a.updatedAt - b.updatedAt).slice(0, -16));
    router.clearCache({ filter: (match) => expired.has(match) });
  }

  function release() {
    paused = true;
    try {
      const lanes = new Set([...(router._preloads?.values() ?? [])].flat());
      router.clearCache({ filter: (match) => lanes.has(match) || match.preload === true });
    } finally {
      paused = false;
    }
  }

  return {
    get pending() {
      return running.size;
    },
    release,
    dispose() {
      stopped = true;
      release();
      running.clear();
    },
    start(navigation: object, intent = false, target?: string) {
      // Reserve one more slot for a touch-down during a burst of viewport predictions.
      if (stopped || paused || !active() || running.size >= (intent ? 3 : 2)) return;
      const href = target ?? router.buildLocation(navigation as never).href;
      if (running.has(href)) return;
      running.add(href);
      const finish = () => {
        running.delete(href);
        if (!stopped) trim();
      };
      try {
        void router.preloadRoute(navigation as never).then(finish, finish);
      } catch {
        finish();
      }
    },
  };
}

export function preloadLink(router: AnyRouter, navigation: object, intent = false, href?: string) {
  // Screen code first: it is cheap, shared with the preload below, and runs even when the
  // prediction lanes are full.
  warmRoute(router, navigation);
  const predictions = (router as AnyRouter & { predictions?: ReturnType<typeof createPredictions> }).predictions;
  if (predictions) predictions.start(navigation, intent, href);
  else void router.preloadRoute(navigation as never);
}
