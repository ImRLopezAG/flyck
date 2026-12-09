import { Android, iOS } from "nitro-core";
import type { View, ViewController } from "nitro-ui-renderer/hybrids";

export * from "#nitro/DrawerHost";

/** One destination in a drawer's list. */
export interface DrawerHostItem {
  /** Reported by `onSelect` and matched against `selectedId`. */
  id: string;
  title: string;
  /** An SF Symbol name. */
  iosIcon?: string;
  /** A drawable resource name, such as a Material Symbol vector. */
  androidIcon?: string;
  /** Shown at the trailing edge of the row, such as an unread count. Empty shows none. */
  badge: string;
  /** Read by screen readers in place of the title. Empty reads the title and the badge. */
  accessibilityLabel: string;
  /** The index of the item's section in `sections`. */
  section: number;
}

/**
 * How a drawer shows its list.
 * - `automatic`: beside the content where there is room for both, over it elsewhere.
 * - `modal`: over the content, opened by an edge swipe or `open()`.
 * - `permanent`: beside the content, everywhere.
 */
export type DrawerHostType = "automatic" | "modal" | "permanent";

/**
 * A native drawer around its children, which are the routed content.
 *
 * iOS shows the list in a `UISplitViewController` sidebar column where the width is regular,
 * and in a UIKit slide-over panel with an interactive edge pan where it is compact. Android
 * shows it in a Material `NavigationView`: modal inside a `DrawerLayout` on phones, and a
 * standard drawer beside the content from Material's expanded width.
 *
 * The children keep their Yoga frames: while the list is docked beside them, React insets them
 * by what `onContentInsetChange` reports, on the leading side for the layout direction.
 */
@iOS({ language: "swift", implementation: { className: "HybridDrawerHost" } })
@Android({ language: "kotlin", implementation: { className: "HybridDrawerHost" } })
export declare class DrawerHost extends View {
  public constructor();
  /** Embeds the drawer's controllers in its screen's controller. iOS only; Android does nothing. */
  attachTo(parent: ViewController): void;
  /** Undoes `attachTo`. */
  removeFromParent(): void;
  /** Section titles in order. An empty title draws a section without a header. */
  sections: string[];
  items: DrawerHostItem[];
  /** The item drawn as selected. Empty selects none. */
  selectedId: string;
  /** The title above the list. Empty shows none. */
  title: string;
  drawerType: DrawerHostType;
  /** The list's width in points (dp on Android). */
  drawerWidth: number;
  /** Whether an edge swipe opens the modal drawer. */
  swipeEnabled: boolean;
  /**
   * Android: whether the top app bar of the screen the drawer is in shows the Material menu
   * glyph as its navigation icon, opening the modal drawer. Not shown while docked. iOS ignores it.
   */
  navigationIcon: boolean;
  /** Android: whether the screen's top app bar shows the drawer's navigation icon now. For tests. */
  readonly navigationIconShown: boolean;
  /** The selection colour as 0xRRGGBBAA, or -1 for the platform's. */
  tintColor: number;
  /** Whether the modal list is open, or the docked list shown. */
  readonly isOpen: boolean;
  /**
   * The open modal panel's frame and the window's size, in points: `[x, y, width, height,
   * windowWidth, windowHeight]`. All zeros while no modal panel is on screen. For tests: an open
   * panel covers the window's full height, over the status bar, toolbar and tabs.
   */
  readonly panelFrame: number[];
  /** Opens the modal list, or shows the docked one. */
  open(animated: boolean): void;
  /** Closes the modal list, or hides the docked one. */
  close(animated: boolean): void;
  /** Called with the item the user picked. */
  onSelect?: (id: string) => void;
  /** Called when the list opens or closes, by the user or by `open`/`close`. */
  onOpenChange?: (open: boolean) => void;
  /**
   * Called when the list docks beside the content or leaves it, with the space the content must
   * leave on its left and right, in points: `drawerWidth` on the leading side while docked.
   */
  onContentInsetChange?: (left: number, right: number) => void;
}
