import { Android, iOS, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/ViewInspector";

/** A rectangle in window coordinates: points on iOS, density-independent pixels on Android. */
export interface InspectedFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * What the platform's accessibility tree says about a view. Its text is cut short natively, and
 * left out for secure text entry; a view's value (what a field holds) is never read.
 */
export interface InspectedAccessibility {
  /** Whether the view is one accessibility element: `isAccessibilityElement`, or an important, focusable node. */
  element: boolean;
  /** The label read for it, at most 80 characters. Absent for secure text entry. */
  label?: string;
  /** The hint read after the label, at most 80 characters. */
  hint?: string;
  /** `button`, `header`, `link`, `image`, `text` or `none`. */
  role: string;
  /** Whether the view takes secure text entry, so its text was left out. */
  secure: boolean;
}

/** A native view as the tap inspector sees it. */
export interface InspectedNativeView {
  /** Whether the view is in a window now. A detached view has an empty frame. */
  attached: boolean;
  frame: InspectedFrame;
  /** The native class, such as `UILabel` or `android.widget.TextView`. */
  nativeClass: string;
  hidden: boolean;
  alpha: number;
  accessibility: InspectedAccessibility;
}

/** Where a tap landed and which of the candidates holds that spot. */
export interface InspectedHit {
  /**
   * The index in the candidates of the innermost one that is, or contains, the view under the
   * point; -1 when none does or the point is outside the window.
   */
  candidate: number;
  /** The deepest view under the point, whether or not a candidate holds it; absent off the window. */
  hit?: InspectedNativeView;
  /** The candidate at `candidate`; absent when none matched. */
  target?: InspectedNativeView;
}

/** Where a captured tap landed, in window coordinates. */
export interface TapPoint {
  x: number;
  y: number;
}

/** Ends a tap capture before its tap. */
export interface TapCaptureSubscription {
  remove: () => void;
}

/**
 * Development-only element picking for the devtools. A capture lays a transparent layer over the
 * key window (iOS) or the activity's content (Android) that takes the next tap instead of the app,
 * reports where it landed and removes itself. Nothing is captured until JavaScript asks, and
 * nothing it learns leaves the device except through the devtools socket.
 */
@Android({ language: "kotlin", implementation: { className: "HybridViewInspector" } })
@iOS({ language: "swift", implementation: { className: "HybridViewInspector" } })
export declare class ViewInspector extends HybridObject {
  public constructor();
  /**
   * Takes the next tap on the app's window instead of the app and calls `onTap` with where it
   * landed, then stops. Removing the subscription first stops without a tap. A new
   * capture replaces one still waiting, which is then removed without calling its `onTap`.
   */
  captureTap(onTap: (point: TapPoint) => void): TapCaptureSubscription;
  /**
   * Finds the frontmost visible view at a point in window coordinates, including views that take
   * no touches such as text and images, and the innermost of `candidates` that is or contains it.
   * Candidates that are not in a window are skipped. Android searches children last-drawn first
   * and does not follow elevation reordering.
   */
  hitTest(x: number, y: number, candidates: View[]): Promise<InspectedHit>;
}
