import { useSyncExternalStore } from "react";

// Route events, logged so the lab can show their order on screen.
let lines: readonly string[] = [];
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const logEvent = (line: string) => {
  lines = [...lines, line].slice(-8);
  listeners.forEach((listener) => listener());
};

/** focus, blur, enter and leave handlers that log under `name`. */
export const logged = (name: string) => ({
  onFocus: () => logEvent(`focus ${name}`),
  onBlur: () => logEvent(`blur ${name}`),
  onEnter: () => logEvent(`enter ${name}`),
  onLeave: () => logEvent(`leave ${name}`),
});

export const useEventLog = () => useSyncExternalStore(subscribe, () => lines);
