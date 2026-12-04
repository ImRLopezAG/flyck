import type { AppState } from "./appState";

/** The part of TanStack Query's `focusManager` the router drives. */
export interface QueryFocusManager {
  setEventListener(setup: (setFocused: (focused?: boolean) => void) => (() => void) | undefined): void;
}

let manager: QueryFocusManager | undefined;

/**
 * Installs TanStack Query's `focusManager`, which nitro-router/entry does when the app can
 * resolve `@tanstack/query-core`, so the router does not depend on it.
 */
export function setQueryFocusManager(focusManager: QueryFocusManager | undefined) {
  manager = focusManager;
}

/**
 * Makes TanStack Query see the app as focused while the window is active, so stale queries
 * refetch when it comes back. Does nothing without a `queryClient` in the router context or
 * without `@tanstack/query-core`.
 */
export function connectQueryFocus(
  context: unknown,
  subscribe: (listener: (state: AppState) => void) => () => void,
  current: () => AppState,
) {
  if (manager === undefined || (context as { queryClient?: unknown } | undefined)?.queryClient === undefined) return;
  manager.setEventListener((setFocused) => {
    // Query counts as focused until told otherwise; saying so again would refetch everything.
    if (current() !== "active") setFocused(false);
    return subscribe((state) => setFocused(state === "active"));
  });
}
