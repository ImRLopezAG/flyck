import { loadHybrid } from "../native/hybrid";
import type { CaptureEvent, CaptureSubscription, ScreenSecurity } from "../specs/ScreenSecurity.nitro";

/** What the screen security store needs from the platform; nitro-router's native module in apps. */
export interface ScreenSecurityHost {
  setSecure(blockCapture: boolean, hideSwitcher: boolean): void;
  isRecording(): boolean;
  addCaptureListener(listener: (event: CaptureEvent) => void): CaptureSubscription;
}

let host: ScreenSecurityHost | undefined;
let loaded = false;
let blocking = false;

/**
 * Replaces the platform side; `undefined` drops it, so the next use loads nitro-router's native
 * module again. Apps never call it; tests do.
 */
export function configureScreenSecurity(next: ScreenSecurityHost | undefined): void {
  host = next;
  loaded = next !== undefined;
  blocking = false;
}

/** The host, loading the native module on first use; undefined without it, as before a native rebuild. */
export function screenSecurityHost(): ScreenSecurityHost | undefined {
  if (!loaded) {
    loaded = true;
    host = loadHybrid<ScreenSecurity>("ScreenSecurity", (error) => {
      if (process.env.NODE_ENV !== "production") {
        console.warn(
          "nitro-router: the native module is missing, so secure screens and capture detection do nothing. Run nitro-ui prepare.",
          error,
        );
      }
    });
  }
  return host;
}

/** Whether the visible screen blocks capture now. Captures of such a screen are not reported. */
export const isBlockingCapture = () => blocking;

export function setBlockingCapture(value: boolean): void {
  blocking = value;
}
