import { Android, iOS, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/AdaptiveNavigation";
export * from "#nitro/WindowPosture";

/**
 * How the navigation chrome is drawn. `sidebar` is a UICollectionView sidebar list on iPad and a
 * NavigationView-style list on Android; `rail` is a Material NavigationRailView (iOS draws its
 * sidebar instead); `bar` is a UITabBar or a Material BottomNavigationView for compact windows.
 */
export type NavigationPresentation = "sidebar" | "rail" | "bar";

/** One destination. `key` is the stable identity the selection is reported by. */
export interface NavigationDestination {
  key: string;
  title: string;
  /** An SF Symbol on iOS, a drawable resource name on Android. */
  icon?: string;
  /** A short badge; empty or absent for none. */
  badge?: string;
  disabled?: boolean;
}

/** `vertical` folds split the window into left and right halves. */
export type FoldOrientation = "vertical" | "horizontal";

/** `halfOpened` is tabletop or book posture; `flat` is fully opened. */
export type FoldState = "flat" | "halfOpened";

/** One folding feature of the window, in points relative to the window's top left. */
export interface WindowFold {
  x: number;
  y: number;
  width: number;
  height: number;
  orientation: FoldOrientation;
  state: FoldState;
  /** Whether the fold hides content (a hinge with a gap) or splits it into two areas. */
  separating: boolean;
}

/**
 * The navigation chrome beside an adaptive layout's content: an iPad sidebar, an Android
 * navigation rail, or a compact bar. It only draws the destinations; the content is React's.
 * The selection is controlled: tapping a destination reports its key, and the view shows
 * `selectedKey` until the app changes it.
 */
@iOS({ language: "swift", implementation: { className: "HybridAdaptiveNavigation" } })
@Android({ language: "kotlin", implementation: { className: "HybridAdaptiveNavigation" } })
export declare class AdaptiveNavigation extends View {
  public constructor();
  presentation: NavigationPresentation;
  destinations: NavigationDestination[];
  /** The selected destination's key; empty for none. */
  selectedKey: string;
  /** Shown above the sidebar's list; ignored by the rail and bar. */
  title: string;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  onSelect?: (key: string) => void;
}

/**
 * Jetpack WindowManager folding features for the attached Android activity. iOS reports none.
 */
@iOS({ language: "swift", implementation: { className: "HybridWindowPosture" } })
@Android({ language: "kotlin", implementation: { className: "HybridWindowPosture" } })
export declare class WindowPosture extends HybridObject {
  public constructor();
  /** The folds now crossing the activity's window. */
  readonly folds: WindowFold[];
  /** Calls `listener` with the folds whenever they change, until `stop` runs. */
  observe(listener: (folds: WindowFold[]) => void): void;
  stop(): void;
}
