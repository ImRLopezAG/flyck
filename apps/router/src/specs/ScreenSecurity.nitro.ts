import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/ScreenSecurity";

/** What was captured: a screenshot, or the start or end of a screen recording or mirroring. */
export type CaptureKind = "screenshot" | "recording";

export interface CaptureEvent {
  kind: CaptureKind;
  /** For a recording, whether it is running now. A screenshot is always `true`. */
  active: boolean;
}

/** Stops a capture listener. */
export interface CaptureSubscription {
  remove: () => void;
}

/**
 * Keeps the visible screen out of screenshots, recordings and the app switcher, and reports
 * captures of the others. It shares the biometric lock's app switcher shield: each owns its own
 * reason for the shield and neither clears what the other set.
 *
 * On Android a screenshot block is `FLAG_SECURE`, and the screen capture callbacks of Android 14
 * and 15 report captures. On iOS the window's layer moves into a secure text field's layer, which
 * the system leaves out of screenshots and recordings, and `UIScreen.isCaptured` and
 * `userDidTakeScreenshotNotification` report captures.
 */
@Android({ language: "kotlin", implementation: { className: "HybridScreenSecurity" } })
@iOS({ language: "swift", implementation: { className: "HybridScreenSecurity" } })
export declare class ScreenSecurity extends HybridObject {
  public constructor();
  /**
   * Sets what the visible screen asks for. `blockCapture` blanks screenshots and recordings of
   * it; `hideSwitcher` blurs or blanks it in the app switcher. Both false lifts the screen's
   * own restrictions and leaves the biometric lock's alone. Returns whether screenshots and
   * recordings are blocked now. When `blockCapture` could not be honoured it returns false and
   * covers the app's windows with an opaque view instead, so the content stays hidden.
   */
  setSecure(blockCapture: boolean, hideSwitcher: boolean): boolean;
  /** Whether the screen is being recorded or mirrored now. Always false on Android below 15. */
  isRecording(): boolean;
  /** Whether `isRecording` can tell: false on Android below 15. */
  canDetectRecording(): boolean;
  /** Receives each screenshot, and each start and end of a recording. */
  addCaptureListener(listener: (event: CaptureEvent) => void): CaptureSubscription;
}
