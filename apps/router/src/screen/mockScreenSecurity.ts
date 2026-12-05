import type { CaptureEvent } from "../specs/ScreenSecurity.nitro";
import { configureScreenSecurity } from "./state";

export interface MockScreenSecurity {
  /** What the visible screen asks for now: capture blocked, hidden in the app switcher. */
  readonly secure: { readonly blockCapture: boolean; readonly hideSwitcher: boolean };
  /** Every request, in order. */
  readonly requests: readonly { blockCapture: boolean; hideSwitcher: boolean }[];
  /** Whether a screen recording is running. */
  readonly recording: boolean;
  /** Sends a screenshot to every `useScreenCapture` callback. */
  screenshot(): void;
  /** Starts or ends a screen recording. */
  record(active: boolean): void;
  /** Restores the native module. */
  restore(): void;
}

/**
 * Replaces the native screen security module, for Node and harness tests: `secure` routes ask it
 * to block capture, and `screenshot()` and `record()` drive `useScreenCapture`.
 */
export function mockScreenSecurity(): MockScreenSecurity {
  const requests: { blockCapture: boolean; hideSwitcher: boolean }[] = [];
  const listeners = new Set<(event: CaptureEvent) => void>();
  let recording = false;
  const send = (event: CaptureEvent) => {
    for (const listener of Array.from(listeners)) listener(event);
  };
  configureScreenSecurity({
    setSecure: (blockCapture, hideSwitcher) => {
      requests.push({ blockCapture, hideSwitcher });
      return blockCapture;
    },
    isRecording: () => recording,
    canDetectRecording: () => true,
    addCaptureListener(listener) {
      listeners.add(listener);
      return { remove: () => void listeners.delete(listener) };
    },
  });
  return {
    get secure() {
      return requests.at(-1) ?? { blockCapture: false, hideSwitcher: false };
    },
    requests,
    get recording() {
      return recording;
    },
    screenshot: () => send({ kind: "screenshot", active: true }),
    record(active) {
      recording = active;
      send({ kind: "recording", active });
    },
    restore: () => configureScreenSecurity(undefined),
  };
}
