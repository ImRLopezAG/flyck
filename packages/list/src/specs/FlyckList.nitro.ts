import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/FlyckListView";
export * from "#nitro/FlyckListCellView";

// A temporary replacement for NitroUI's native ListView (nitro-ui-renderer 0.6.0). Same methods and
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

export interface FlyckListSize {
  width: number;
  height: number;
}

/**
 * NitroUI's ScrollEvent plus the metrics a FlashList/Legend List style API needs: content size,
 * viewport size and the visible row range. Sent on scroll and when the content size changes.
 */
export interface FlyckListScrollEvent {
  contentOffset: FlyckListPoint;
  /** Scroll-axis content size in points, padding included. Estimated where rows have no declared size. */
  contentSize: FlyckListSize;
  /** The list's own size in points. */
  layoutMeasurement: FlyckListSize;
  /** Index of the first row with any visible pixel, or -1 when none is laid out. */
  firstVisibleIndex: number;
  /** Index of the last row with any visible pixel, or -1 when none is laid out. */
  lastVisibleIndex: number;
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
  /**
   * Rows that stick to the leading edge once scrolled past, each until the next one pushes it
   * out. The list renders the current one into an overlay cell through the snapshot's renderer.
   */
  setStickyItemIds(ids: string[]): void;
  showsVerticalScrollIndicator: boolean;
  showsHorizontalScrollIndicator: boolean;
  /** The refresh rate of the display showing the list now, in Hz. Debug warnings take the frame budget from it. */
  readonly refreshRate: number;
  applySnapshot(
    items: FlyckListItem[],
    animated: boolean,
    renderer: (cellId: number, container: View, itemId: string, index: number) => void,
    onApplied: () => void,
  ): void;
  /**
   * applySnapshot as a change to the rows applied last: `deleteCount` rows at `start` are replaced
   * by `inserted`, and rows outside that range at `updatedIndices` (indices in the new rows) become
   * `updated`. A message appended to a 10,000-row chat sends one item instead of 10,000.
   */
  applySnapshotChanges(
    start: number,
    deleteCount: number,
    inserted: FlyckListItem[],
    updatedIndices: number[],
    updated: FlyckListItem[],
    animated: boolean,
    renderer: (cellId: number, container: View, itemId: string, index: number) => void,
    onApplied: () => void,
  ): void;
  clearDataSource(): void;
  /**
   * iOS: cell roots to render ahead for each row type in the data that has fewer cells, bound to
   * the nearest offscreen row of the type while the list is idle, so the first row of a type does
   * not pay its first-use cost on screen. 0 turns it off. Default 1, at most 4. Android ignores it:
   * a type's first bind costs no more there than any other.
   */
  setPrewarmRowsPerType(count: number): void;
  /**
   * How much work the list does ahead of the rows on screen, 0 to 1, from the JS frame scheduler's
   * pressure. Android scales render-ahead's reach by it (0 stops it and releases the rows bound
   * ahead); iOS releases prewarmed roots it no longer wants at 0. Default 1.
   */
  setRenderAheadScale(scale: number): void;
  /**
   * Called on the main thread when the system reports memory pressure: 1 moderate, 2 critical. The
   * list has already released its spare cells and rows bound ahead by then.
   */
  setOnMemoryPressure(callback: ((level: number) => void) | undefined): void;
  /** Scrolls to a scroll-axis offset in points, clamped to the content. Cancels the anchor. */
  scrollToOffset(offset: number, animated: boolean): void;
  /** @internal Device tests: behave as if a finger were (true) or were not (false) on the list. */
  simulateTouch(touching: boolean): void;
}
