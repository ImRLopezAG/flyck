import type { AppState } from "./appState";

/** The part of TanStack Query's `focusManager` the router drives. */
export interface QueryFocusManager {
  setEventListener(setup: (setFocused: (focused?: boolean) => void) => (() => void) | undefined): void;
}

let manager: QueryFocusManager | undefined;

/**
 * Installs TanStack Query's `focusManager`, which flyck/entry does when the app can
 * resolve `@tanstack/query-core`, so the router does not depend on it.
 */
export function setQueryFocusManager(focusManager: QueryFocusManager | undefined) {
  manager = focusManager;
}

interface FocusWindow {
  current: () => AppState;
  stop?: () => void;
}

const windows = new Set<FocusWindow>();
let installedOn: QueryFocusManager | undefined;
let setQueryFocused: ((focused?: boolean) => void) | undefined;
// Query counts as focused until told otherwise; saying so again would refetch everything.
let reported = true;

const anyActive = () => Array.from(windows).some((window) => window.current() === "active");

function report() {
  if (setQueryFocused === undefined || windows.size === 0) return;
  const focused = anyActive();
  if (focused === reported) return;
  reported = focused;
  setQueryFocused(focused);
}

/**
 * Makes TanStack Query see the app as focused while any connected window is active, so stale
 * queries refetch when it comes back. Does nothing without a `queryClient` in the router context
 * or without `@tanstack/query-core`. Returns a function that stops counting this window.
 */
export function connectQueryFocus(
  context: unknown,
  subscribe: (listener: (state: AppState) => void) => () => void,
  current: () => AppState,
): () => void {
  if (manager === undefined || (context as { queryClient?: unknown } | undefined)?.queryClient === undefined) {
    return () => {};
  }
  const window: FocusWindow = { current };
  windows.add(window);
  window.stop = subscribe(report);
  if (installedOn !== manager) {
    installedOn = manager;
    manager.setEventListener((setFocused) => {
      setQueryFocused = setFocused;
      reported = true;
      report();
      return () => {
        if (setQueryFocused === setFocused) setQueryFocused = undefined;
      };
    });
  } else {
    report();
  }
  return () => {
    if (!windows.delete(window)) return;
    window.stop?.();
    report();
  };
}

/** Forgets every connected window; for tests. */
export function resetQueryFocus() {
  for (const window of windows) window.stop?.();
  windows.clear();
  installedOn = undefined;
  setQueryFocused = undefined;
  reported = true;
}
