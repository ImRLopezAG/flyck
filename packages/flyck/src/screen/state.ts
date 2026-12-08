import { loadHybrid } from "../native/hybrid";
import type { CaptureEvent, CaptureSubscription, ScreenSecurity } from "../specs/ScreenSecurity.nitro";
import { NOT_SECURE, type SecureRequest } from "./options";

/** What the screen security store needs from the platform; flyck's native module in apps. */
export interface ScreenSecurityHost {
  /** Returns whether screenshots and recordings are blocked now, as asked. */
  setSecure(blockCapture: boolean, hideSwitcher: boolean): boolean;
  isRecording(): boolean;
  /** Whether the platform can tell that the screen is being recorded. */
  canDetectRecording(): boolean;
  addCaptureListener(listener: (event: CaptureEvent) => void): CaptureSubscription;
}

let host: ScreenSecurityHost | undefined;
let loaded = false;
let blocking = false;

/**
 * Replaces the platform side; `undefined` drops it, so the next use loads flyck's native
 * module again. Apps never call it; tests do.
 */
export function configureScreenSecurity(next: ScreenSecurityHost | undefined): void {
  host = next;
  loaded = next !== undefined;
  blocking = false;
  requests.clear();
  applied = NOT_SECURE;
}

/** The host, loading the native module on first use; undefined without it, as before a native rebuild. */
export function screenSecurityHost(): ScreenSecurityHost | undefined {
  if (!loaded) {
    loaded = true;
    host = loadHybrid<ScreenSecurity>("ScreenSecurity", (error) => {
      if (process.env.NODE_ENV !== "production") {
        console.warn(
          "flyck: the native module is missing, so secure screens and capture detection do nothing. Run nitro-ui prepare.",
          error,
        );
      }
    });
  }
  return host;
}

/**
 * Whether the native module confirmed that capture is blocked now. Captures are not reported
 * then, since they came out blank. A request the native module could not honour leaves this
 * false, so captures of the sensitive screen still reach the app.
 */
export const isBlockingCapture = () => blocking;

export function setBlockingCapture(value: boolean): void {
  blocking = value;
}

/** Each owner's request (one per window's router); the native module gets their union. */
const requests = new Map<object, SecureRequest>();
let applied: SecureRequest = NOT_SECURE;

/**
 * Sets what `owner` asks for; `undefined` drops its request. The native module is asked for what
 * every owner asks for together, so one window leaving its secure screen keeps another's.
 */
export function setSecureRequest(owner: object, request: SecureRequest | undefined): void {
  if (request === undefined || (!request.blockCapture && !request.hideSwitcher)) requests.delete(owner);
  else requests.set(owner, request);
  let blockCapture = false;
  let hideSwitcher = false;
  for (const one of requests.values()) {
    blockCapture ||= one.blockCapture;
    hideSwitcher ||= one.hideSwitcher;
  }
  if (blockCapture === applied.blockCapture && hideSwitcher === applied.hideSwitcher) return;
  // Until the native module confirms it, nothing counts as blocked.
  blocking = false;
  try {
    const confirmed = screenSecurityHost()?.setSecure(blockCapture, hideSwitcher) === true;
    // Recorded only once the native call returned, so a failed one is tried again next time.
    applied = { blockCapture, hideSwitcher };
    blocking = blockCapture && confirmed;
    if (blockCapture && !confirmed && process.env.NODE_ENV !== "production") {
      console.warn("flyck: screenshots of the secure screen could not be blocked, so captures are reported.");
    }
  } catch (error) {
    console.error("flyck: securing the screen failed.", error);
  }
}
