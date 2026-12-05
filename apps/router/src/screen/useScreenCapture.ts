import { useEffect, useRef, useState } from "react";
import type { CaptureEvent, CaptureKind } from "../specs/ScreenSecurity.nitro";
import { isBlockingCapture, screenSecurityHost } from "./state";

export type ScreenCaptureEvent = CaptureEvent;
export type { CaptureKind };

/**
 * Calls `callback` for each screenshot, and each start and end of a screen recording or
 * mirroring, while the component is mounted. A capture of a screen that blocks capture
 * (`secure`) is not reported, since it came out blank. It reports screenshots on iOS and Android
 * 14 and later, and recordings on iOS and Android 15 and later. Returns whether the screen is
 * being recorded now.
 */
export function useScreenCapture(callback?: (event: ScreenCaptureEvent) => void): { recording: boolean } {
  const latest = useRef(callback);
  latest.current = callback;
  const [recording, setRecording] = useState(() => {
    try {
      return screenSecurityHost()?.isRecording() ?? false;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const host = screenSecurityHost();
    if (host === undefined) return;
    const subscription = host.addCaptureListener((event) => {
      if (event.kind === "recording") setRecording(event.active);
      if (isBlockingCapture()) return;
      latest.current?.(event);
    });
    return () => subscription.remove();
  }, []);
  return { recording };
}
