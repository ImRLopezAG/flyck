import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/FlyckListView";
export * from "#nitro/FlyckListCellView";

// A temporary replacement for NitroUI's native ListView (nitro-ui-renderer 0.4.0). Same methods and
// the same JavaScript List on top, so going back to upstream is deleting this file. It exists for
// three fixes that are not upstream yet: exact item sizes, keeping the reading position when rows
// change above the viewport, and not anchoring under a finger. See docs/upstream/nitro-ui-list.md.

/** Metadata for one row. Item payloads stay in JavaScript. Mirrors NitroUI's ListItemDescriptor. */
export interface FlyckListItem {
  id: string;
  type: string;
  version: number;
  width?: number;
  height?: number;
}

/** Scrollable space inside the list, in points. Mirrors NitroUI's EdgeInsets. */
export interface FlyckListInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface FlyckListPoint {
  x: number;
  y: number;
}

/** Mirrors NitroUI's ScrollEvent. */
export interface FlyckListScrollEvent {
  contentOffset: FlyckListPoint;
}

/** The view a row's React content renders into. Created by the list, one per recycled cell. */
@iOS({ language: "swift", implementation: { className: "HybridFlyckListCellView" } })
@Android({ language: "kotlin", implementation: { className: "HybridFlyckListCellView" } })
export declare class FlyckListCellView extends View {}

/**
 * A recycling native list: UICollectionView on iOS, RecyclerView on Android. Its method set is
 * NitroUI ListView's, so NitroUI's JavaScript List drives it unchanged.
 */
@iOS({ language: "swift", implementation: { className: "HybridFlyckListView" } })
@Android({ language: "kotlin", implementation: { className: "HybridFlyckListView" } })
export declare class FlyckListView extends View {
  /** Layout and snapshot updates are coalesced into one microtask after the current JS turn. */
  public constructor(queueMicrotask: (apply: () => void) => void);

  setOnScroll(callback: ((event: FlyckListScrollEvent) => void) | undefined): void;
  setHorizontal(horizontal: boolean): void;
  setRefreshControl(onRefresh: () => void, refreshing: boolean, offset: number, tint: number | undefined): void;
  clearRefreshControl(): void;
  setEstimatedItemSize(size: number | undefined): void;
  /** Aligns the item inside the padded viewport until the user drags. Ignored while a finger is on the list. */
  setAnchorItemId(id: string | undefined, alignment?: number): void;
  setContentPadding(padding: FlyckListInsets): void;
  showsVerticalScrollIndicator: boolean;
  showsHorizontalScrollIndicator: boolean;
  applySnapshot(
    items: FlyckListItem[],
    animated: boolean,
    renderer: (cellId: number, container: View, itemId: string, index: number) => void,
    onApplied: () => void,
  ): void;
  clearDataSource(): void;
  /** @internal Device tests: behave as if a finger were (true) or were not (false) on the list. */
  simulateTouch(touching: boolean): void;
}
