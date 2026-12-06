import { useEffect, useRef, useState } from "react";
import type { CaptureEvent, CaptureKind } from "../specs/ScreenSecurity.nitro";
import { isBlockingCapture, screenSecurityHost } from "./state";

export type ScreenCaptureEvent = CaptureEvent;
export type { CaptureKind };

/** Whether the screen is being recorded, and whether the platform can tell at all. */
export interface ScreenRecordingState {
  recording: boolean;
  /** False where recordings cannot be detected (Android below 15, or without the native module). */
  available: boolean;
}

/** Reads the native recording state now. */
export function readRecording(): ScreenRecordingState {
  try {
    const host = screenSecurityHost();
    if (host === undefined || !host.canDetectRecording()) return { recording: false, available: false };
    return { recording: host.isRecording(), available: true };
  } catch {
    return { recording: false, available: false };
  }
}

/**
 * Calls `callback` for each screenshot, and each start and end of a screen recording or
 * mirroring, while the component is mounted. A capture of a screen whose capture the native
 * module confirmed blocked (`secure`) is not reported, since it came out blank. It reports
 * screenshots on iOS and Android 14 and later, and recordings on iOS and Android 15 and later.
 * Returns whether the screen is being recorded now, and `available: false` where that cannot be
 * known.
 */
export function useScreenCapture(callback?: (event: ScreenCaptureEvent) => void): ScreenRecordingState {
  const latest = useRef(callback);
  latest.current = callback;
  const [state, setState] = useState(readRecording);
  useEffect(() => {
    const host = screenSecurityHost();
    if (host === undefined) return;
    const subscription = host.addCaptureListener((event) => {
      if (event.kind === "recording") setState((previous) => ({ ...previous, recording: event.active }));
      if (isBlockingCapture()) return;
      latest.current?.(event);
    });
    // The native side may learn the current state only once a listener registers.
    const now = readRecording();
    setState((previous) =>
      previous.recording === now.recording && previous.available === now.available ? previous : now,
    );
    return () => subscription.remove();
  }, []);
  return state;
}
