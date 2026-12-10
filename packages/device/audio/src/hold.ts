import type { HoldPhase } from "./specs/Audio.nitro";

/** What a press-and-hold on the record button means, step by step. */
export type HoldAction =
  /** The press settled: start recording. */
  | { type: "start" }
  /** The finger moved: how far toward cancelling and toward locking, each from 0 to 1. */
  | { type: "slide"; cancel: number; lock: number }
  /** Slid up far enough: keep recording hands-free. */
  | { type: "lock" }
  /** Slid sideways far enough, or the system took the touch: discard it. */
  | { type: "cancel" }
  /** Let go while neither locked nor cancelled: send it. */
  | { type: "send" };

export interface HoldTrackerOptions {
  /** Points to slide toward the leading edge to cancel. Defaults to 110. */
  cancelDistance?: number;
  /** Points to slide up to lock. Defaults to 80. */
  lockDistance?: number;
  /** Right-to-left layouts cancel by sliding right. */
  rtl?: boolean;
}

export interface HoldTracker {
  /** Feeds one phase of the native gesture; returns what it means, if anything. */
  update(phase: HoldPhase, dx: number, dy: number): HoldAction | undefined;
  /** Whether the current hold locked. */
  readonly locked: boolean;
}

/**
 * Turns a hold gesture's phases and travel into record actions: start on press, cancel past
 * `cancelDistance` toward the leading edge, lock past `lockDistance` up, send on release. Pure,
 * so any UI (or a test) can drive it.
 */
export function createHoldTracker(options: HoldTrackerOptions = {}): HoldTracker {
  const { cancelDistance = 110, lockDistance = 80, rtl = false } = options;
  let active = false;
  let locked = false;
  return {
    get locked() {
      return locked;
    },
    update(phase, dx, dy) {
      if (phase === "began") {
        active = true;
        locked = false;
        return { type: "start" };
      }
      if (!active) return undefined;
      if (phase === "cancelled") {
        active = false;
        // A locked recording carries on without the finger.
        return locked ? undefined : { type: "cancel" };
      }
      if (phase === "ended") {
        active = false;
        return locked ? undefined : { type: "send" };
      }
      if (locked) return undefined;
      const toward = rtl ? dx : -dx;
      const cancel = Math.min(1, Math.max(0, toward / cancelDistance));
      const lock = Math.min(1, Math.max(0, -dy / lockDistance));
      if (cancel >= 1) {
        active = false;
        return { type: "cancel" };
      }
      if (lock >= 1) {
        locked = true;
        return { type: "lock" };
      }
      return { type: "slide", cancel, lock };
    },
  };
}
