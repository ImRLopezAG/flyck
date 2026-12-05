import { useSyncExternalStore } from "react";
import { loadHybrid } from "../native/hybrid";
import type {
  AccessibilityState,
  AccessibilitySubscription,
  RouterAccessibility,
} from "../specs/RouterAccessibility.nitro";

/** What the accessibility store needs from the platform; nitro-router's native module in apps. */
export interface AccessibilityHost {
  getState(): AccessibilityState;
  addListener(listener: (state: AccessibilityState) => void): AccessibilitySubscription;
  moveFocus(target: string, announcement: string, custom: boolean): void;
}

/** What `useAccessibility()` returns: the system's accessibility settings, live. */
export type { AccessibilityState };

const DEFAULT_STATE: AccessibilityState = { screenReader: false, reduceMotion: false, boldText: false, fontScale: 1 };

let host: AccessibilityHost | undefined;
let loaded = false;
let current: AccessibilityState = DEFAULT_STATE;
let stopHost: (() => void) | undefined;
const listeners = new Set<() => void>();

const same = (a: AccessibilityState, b: AccessibilityState) =>
  a.screenReader === b.screenReader &&
  a.reduceMotion === b.reduceMotion &&
  a.boldText === b.boldText &&
  a.fontScale === b.fontScale;

function update(next: AccessibilityState) {
  if (same(current, next)) return;
  current = {
    screenReader: next.screenReader,
    reduceMotion: next.reduceMotion,
    boldText: next.boldText,
    fontScale: next.fontScale,
  };
  for (const listener of listeners) listener();
}

/**
 * Replaces the platform side; `undefined` drops it, so the next read loads nitro-router's native
 * module again. Apps never call it; tests do.
 */
export function configureAccessibility(next: AccessibilityHost | undefined): void {
  stopHost?.();
  stopHost = undefined;
  host = next;
  loaded = next !== undefined;
  current = DEFAULT_STATE;
  if (next !== undefined) attach(next);
  for (const listener of listeners) listener();
}

function attach(next: AccessibilityHost) {
  current = next.getState();
  const subscription = next.addListener(update);
  stopHost = () => subscription.remove();
}

/** The host, loading the native module on first use; undefined without it, as before a native rebuild. */
export function accessibilityHost(): AccessibilityHost | undefined {
  if (!loaded) {
    loaded = true;
    host = loadHybrid<RouterAccessibility>("RouterAccessibility", (error) => {
      if (process.env.NODE_ENV !== "production") {
        console.warn(
          "nitro-router: the native module is missing, so accessibility settings read as off. Run nitro-ui prepare.",
          error,
        );
      }
    });
    if (host !== undefined) attach(host);
  }
  return host;
}

/** The system's accessibility settings now. */
export function getAccessibility(): AccessibilityState {
  accessibilityHost();
  return current;
}

/** Calls `onChange` when a setting changes. */
export function subscribeAccessibility(onChange: () => void): () => void {
  accessibilityHost();
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
}

/**
 * Whether a screen reader runs, whether the system asks for less motion or bold text, and how
 * much it scales text, re-rendering when any of them changes.
 */
export function useAccessibility(): AccessibilityState {
  return useSyncExternalStore(subscribeAccessibility, getAccessibility, getAccessibility);
}
