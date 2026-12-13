/** Whether a window is in the foreground and taking input, visible but not, or off screen. */
export type AppState = "active" | "inactive" | "background";

export type AppStateListener = (state: AppState, previous: AppState) => void;

/** A window with no report yet is taken as active: it reports otherwise as soon as it is not. */
const DEFAULT_STATE: AppState = "active";

const states = new Map<string, AppState>();
const listeners = new Map<string, Set<AppStateListener>>();
const primaryListeners = new Set<AppStateListener>();
const activations = new Map<string, number>();
let activationCount = 0;
let connecting: string | undefined;
let primary: string | undefined;
/** Connected windows, in the order they connected. */
const connected = new Set<string>();

/** The id the next router binds to when none is given: the window being created. */
export const connectingWindow = () => connecting;

/** Sets the window the next router is created for; flyck/entry does this per window. */
export function setConnectingWindow(windowId: string | undefined) {
  connecting = windowId;
  if (windowId !== undefined) connected.add(windowId);
  primary ??= windowId;
}

/** The app's first window; undefined until one connects, as in an app without the native module. */
export const primaryWindow = () => primary;

export const appStateOf = (windowId: string) => states.get(windowId) ?? DEFAULT_STATE;

/** Records a window's new app state and tells that window's listeners, only when it changed. */
export function reportAppState(windowId: string, state: AppState) {
  const previous = appStateOf(windowId);
  if (previous === state) return;
  states.set(windowId, state);
  if (state === "active") activations.set(windowId, ++activationCount);
  // A copy, so a listener that unsubscribes does not skip the next one.
  const toCall = [...(listeners.get(windowId) ?? [])];
  if (windowId === primary) toCall.push(...primaryListeners);
  notify(toCall, state, previous);
}

function notify(toCall: AppStateListener[], state: AppState, previous: AppState) {
  for (const listener of toCall) {
    try {
      listener(state, previous);
    } catch (error) {
      console.error("flyck: an app state listener threw.", error);
    }
  }
}

/**
 * Of `windowIds`, the one taking input: an active window before an inactive one before one in the
 * background, and among those the one that became active last. A window that never reported
 * counts as active but ranks behind every window that became active since, and ties keep the
 * order given.
 */
export function focusedWindowOf(windowIds: readonly string[]): string | undefined {
  const rank = { active: 2, inactive: 1, background: 0 } as const;
  let best: string | undefined;
  for (const windowId of windowIds) {
    if (best === undefined) {
      best = windowId;
      continue;
    }
    const byState = rank[appStateOf(windowId)] - rank[appStateOf(best)];
    const byActivation = (activations.get(windowId) ?? 0) - (activations.get(best) ?? 0);
    if (byState > 0 || (byState === 0 && byActivation > 0)) best = windowId;
  }
  return best;
}

/** Calls `listener` on each change of a window's app state. Returns a function that stops it. */
export function subscribeAppState(windowId: string, listener: AppStateListener) {
  let set = listeners.get(windowId);
  if (set === undefined) listeners.set(windowId, (set = new Set()));
  set.add(listener);
  return () => {
    set.delete(listener);
    if (set.size === 0 && listeners.get(windowId) === set) listeners.delete(windowId);
  };
}

/**
 * Calls `listener` on each change of the primary window's app state, whichever window that is when
 * it changes, so it can be added before any window connects. Returns a function that stops it.
 */
export function subscribePrimaryAppState(listener: AppStateListener) {
  primaryListeners.add(listener);
  return () => {
    primaryListeners.delete(listener);
  };
}

/**
 * Forgets a window whose scene went away: its state, and its place as the primary window, which
 * passes to the window that connected after it, oldest first.
 */
export function forgetWindow(windowId: string) {
  const previous = appStateOf(windowId);
  connected.delete(windowId);
  states.delete(windowId);
  activations.delete(windowId);
  if (connecting === windowId) connecting = undefined;
  if (primary === windowId) {
    primary = connected.values().next().value;
    if (primary !== undefined) {
      const next = appStateOf(primary);
      if (next !== previous) notify([...primaryListeners], next, previous);
    }
  }
}

/** Forgets every window's state and listeners; for tests. */
export function resetAppStates() {
  primary = undefined;
  connected.clear();
  states.clear();
  activations.clear();
  activationCount = 0;
  listeners.clear();
  primaryListeners.clear();
  connecting = undefined;
}
