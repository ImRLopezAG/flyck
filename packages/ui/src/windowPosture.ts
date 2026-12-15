import { useSyncExternalStore } from "react";
import { loadHybrid } from "./base/hybrid";
import type { WindowFold, WindowPosture } from "./specs/AdaptiveNavigation.nitro";

const NO_FOLDS: readonly WindowFold[] = [];
const listeners = new Set<() => void>();
let folds: readonly WindowFold[] = NO_FOLDS;
let posture: WindowPosture | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    // One native observer for the whole app, started by the first subscriber.
    posture ??= loadHybrid<WindowPosture>("WindowPosture");
    try {
      posture?.observe((next) => {
        folds = next.length === 0 ? NO_FOLDS : next;
        for (const notify of listeners) notify();
      });
      const initial = posture?.folds;
      folds = initial?.length ? initial : NO_FOLDS;
    } catch {
      folds = NO_FOLDS;
    }
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      posture?.stop();
      posture = undefined;
      folds = NO_FOLDS;
    }
  };
}

const snapshot = () => folds;

/** The folds crossing the app's window: empty on iOS, and on Android screens without folds. */
export function useWindowFolds(): readonly WindowFold[] {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
