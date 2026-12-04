/** Whether a window is in the foreground and taking input, visible but not, or off screen. */
export type AppState = "active" | "inactive" | "background";

export type AppStateListener = (state: AppState, previous: AppState) => void;

/** A window with no report yet is taken as active: it reports otherwise as soon as it is not. */
const DEFAULT_STATE: AppState = "active";

const states = new Map<string, AppState>();
const listeners = new Map<string, Set<AppStateListener>>();
let connecting: string | undefined;
let primary: string | undefined;

/** The id the next router binds to when none is given: the window being created. */
export const connectingWindow = () => connecting;

/** Sets the window the next router is created for; nitro-router/entry does this per window. */
export function setConnectingWindow(windowId: string | undefined) {
  connecting = windowId;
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
  // A copy, so a listener that unsubscribes does not skip the next one.
  for (const listener of Array.from(listeners.get(windowId) ?? [])) {
    try {
      listener(state, previous);
    } catch (error) {
      console.error("nitro-router: an app state listener threw.", error);
    }
  }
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

/** Forgets every window's state and listeners; for tests. */
export function resetAppStates() {
  primary = undefined;
  states.clear();
  listeners.clear();
  connecting = undefined;
}
