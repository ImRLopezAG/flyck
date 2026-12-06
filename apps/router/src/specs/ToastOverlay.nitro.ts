import { Android, iOS, type HybridObject } from "nitro-core";
import type { ViewController } from "nitro-ui-renderer/hybrids";

export * from "#nitro/ToastOverlay";

/** A toast Android's Snackbar shows. Colours are 0xRRGGBBAA. */
export interface SnackbarRequest {
  text: string;
  actionLabel?: string;
  /** Milliseconds on screen; -1 until dismissed. */
  durationMs: number;
  backgroundColor?: number;
  textColor?: number;
  actionColor?: number;
}

/** Stops a Snackbar early. */
export interface SnackbarHandle {
  dismiss: () => void;
}

/**
 * The toast overlay: a window above every navigator, modal and sheet that holds a React root of
 * its own, one per toast position. iOS uses a pass-through `UIWindow` above the alert level that
 * fills the screen; Android uses a window attached to the activity, sized to the toasts, so
 * touches elsewhere reach the app. Also Android's Snackbar, haptics and announcements.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridToastOverlay" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridToastOverlay" },
})
export declare class ToastOverlay extends HybridObject {
  public constructor();
  /** Whether the overlay window fills the screen (iOS), rather than only the toasts' area (Android). */
  readonly fillsScreen: boolean;
  /** Puts `controller`'s view in the overlay window for `position` and brings it above everything else. */
  show(position: string, controller: ViewController): void;
  /** The height of the toasts at `position`, in points; Android sizes the window to it. */
  setContentHeight(position: string, height: number): void;
  /** Removes the overlay window for `position` once it has no toasts. */
  hide(position: string): void;
  /** Shows a Snackbar (Android) and returns a handle, or undefined where there is none (iOS). */
  showSnackbar(request: SnackbarRequest, onAction: () => void, onDismiss: () => void): SnackbarHandle | undefined;
  /** Plays the notification haptic for `success`, `warning` or `error`. */
  playHaptic(kind: string): void;
  /**
   * How far from the screen's bottom edge the app's own bars reach on the screen shown now: the
   * home indicator, a tab bar, a toolbar or iOS 26's bottom search bar. 0 where the platform places
   * its toasts itself.
   */
  bottomObstruction(): number;
  /** Has VoiceOver or TalkBack read `text`. */
  announce(text: string): void;
}
