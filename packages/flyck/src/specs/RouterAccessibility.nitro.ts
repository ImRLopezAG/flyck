import { Android, iOS, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/RouterAccessibility";

/** What the system's accessibility settings are now. */
export interface AccessibilityState {
  /** Whether VoiceOver on iOS or TalkBack on Android is running. */
  screenReader: boolean;
  /** Whether the system asks apps to cut back motion: Reduce Motion on iOS, Remove animations on Android. */
  reduceMotion: boolean;
  /** Whether the system asks for bold text. */
  boldText: boolean;
  /** How much the user has scaled text; 1 is the default size. */
  fontScale: number;
}

/** Stops an accessibility listener. */
export interface AccessibilitySubscription {
  remove: () => void;
}

/**
 * The system's accessibility settings, live, and the screen reader focus. It reads them from
 * `UIAccessibility` on iOS, and from `AccessibilityManager`, the animator duration scale and the
 * configuration's font scale on Android.
 */
@Android({ language: "kotlin", implementation: { className: "HybridRouterAccessibility" } })
@iOS({ language: "swift", implementation: { className: "HybridRouterAccessibility" } })
export declare class RouterAccessibility extends HybridObject {
  public constructor();
  /** The latest settings. */
  getState(): AccessibilityState;
  /** Receives each change of the settings. */
  addListener(listener: (state: AccessibilityState) => void): AccessibilitySubscription;
  /**
   * Moves the screen reader to the visible screen: `header` focuses its navigation bar title,
   * `firstElement` its first element, and `none` leaves focus where it is. A non-empty
   * `announcement` is spoken afterwards; `custom` says the app chose it, so it is spoken even
   * when focusing the header already reads the title. Does nothing without a screen reader.
   */
  moveFocus(target: string, announcement: string, custom: boolean): void;
  /**
   * How many views hold custom accessibility actions of rows (menus and swipe actions) after a
   * garbage collection, for tests that catch unmounted rows kept alive. Always 0 on iOS.
   */
  trackedActionTargets(): number;
  /**
   * Makes `view` one accessibility element read as `label`, with `hint` after it and as a button
   * when `button`: `isAccessibilityElement` with the label, hint and button trait on iOS, and the
   * content description, a focusable node and the Button class name on Android. An empty label
   * makes it a plain container again, whose children are read one by one.
   */
  setElement(view: View, label: string, hint: string, button: boolean): void;
}
