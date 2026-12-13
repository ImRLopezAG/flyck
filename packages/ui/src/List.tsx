import { NitroModules } from "nitro-core";
import {
  createContext,
  createElement,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type Dispatch,
  type ReactElement,
  type ReactNode,
  type Ref,
  type SetStateAction,
} from "react";
import {
  List as NitroList,
  ListDataSource,
  registerView,
  type ListProps as NitroListProps,
  type ListRenderers,
  type ScrollEvent,
} from "nitro-ui-renderer";
import { getFrameScheduler, type PressureLevel } from "./frameScheduler";
import { createBindMonitor } from "./listBindMonitor";

// TEMPORARY native view: flyck's List is NitroUI's List (same component, data source and cell
// recycling) on flyck's own native list view, which adds fixes NitroUI 0.6.0 lacks: exact item
// sizes, keeping the reading position when rows change above the viewport, no anchoring under a
// finger, programmatic scrolling and scroll metrics. See docs/upstream/nitro-ui-list.md.
//
// On top of it, this file gives List the props of FlashList v2 and Legend List (data, renderItem,
// keyExtractor, getItemType, headers, separators, edge callbacks, viewability, a scroll ref), so
// code ports with few edits. The NitroUI `dataSource` + `renderers` form still works.

/** The prop that routes one List instance to flyck's native view. Not a NitroUI prop; ignored there. */
const FLYCK_NATIVE = "flyckNativeList";
/** The prop that hands the List its native view, for scrolling and anchoring from JavaScript. */
const FLYCK_HANDLE = "flyckListHandle";

type NativeList = {
  setHorizontal(horizontal: boolean): void;
  setStickyItemIds?(ids: string[]): void;
  simulateTouch?(touching: boolean): void;
  scrollToOffset?(offset: number, animated: boolean): void;
  setAnchorItemId?(id: string | undefined, alignment?: number): void;
  /** The display's refresh rate in Hz now. */
  readonly refreshRate?: number;
  setPrewarmRowsPerType?(count: number): void;
  /** Native builds from before the frame scheduler lack these two. */
  setRenderAheadScale?(scale: number): void;
  setOnMemoryPressure?(callback: ((level: number) => void) | undefined): void;
};
type NativeListClass = new (queueMicrotask: (apply: () => void) => void) => NativeList;
type Handle = { current: NativeList | undefined };
type HostProps = { horizontal: boolean; [FLYCK_NATIVE]?: boolean; [FLYCK_HANDLE]?: Handle };

/** Dev warnings; unit tests run without the bundler's `__DEV__`. */
const DEV = typeof __DEV__ !== "undefined" && __DEV__;

let installed = false;
let latest: NativeList | undefined;

function nativeClass(name: string): NativeListClass | undefined {
  try {
    return NitroModules.getHybridClass(name) as NativeListClass;
  } catch {
    return undefined;
  }
}

/**
 * NitroUI's List always renders the "ListView" host. Its factory receives the props, so flyck's
 * factory builds flyck's view for a flyck List and NitroUI's own view for every other List.
 * Prop setters stay NitroUI's: both views have the same methods.
 */
function install() {
  if (installed) return;
  installed = true;
  const factory = (props: HostProps) => {
    const flyck = props[FLYCK_NATIVE] === true ? nativeClass("flyck_list.FlyckListView") : undefined;
    if (DEV && props[FLYCK_NATIVE] === true && flyck === undefined) {
      // Release bundles fail first in the bundler plugin. Development bundles skip that check, so this
      // is where they fail, and it also catches a stale native build.
      throw new Error(
        "flyck: List needs @flyck/list, the native view behind it, and this app's native build does not " +
          "include it. Run `bunx flyck add list`, then rebuild the app.",
      );
    }
    const Native = flyck ?? nativeClass("renderer.ListView")!;
    const list = new Native(queueMicrotask);
    list.setHorizontal(props.horizontal);
    if (flyck !== undefined) {
      latest = list;
      const handle = props[FLYCK_HANDLE];
      if (handle !== undefined) handle.current = list;
    }
    return list;
  };
  registerView("ListView", factory as never);
}

// ---------------------------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------------------------

/** A scroll event: NitroUI's `ScrollEvent` plus the metrics flyck's native list reports. */
export interface ListScrollEvent extends ScrollEvent {
  /** Content size in points, padding included. Estimated where rows have no declared size. */
  contentSize: { width: number; height: number };
  /** The list's own size in points. */
  layoutMeasurement: { width: number; height: number };
  /** Index (in list rows, header included) of the first row with a visible pixel, or -1. */
  firstVisibleIndex: number;
  /** Index (in list rows, header included) of the last row with a visible pixel, or -1. */
  lastVisibleIndex: number;
}

/** What `renderItem` receives. Same shape as FlashList's and Legend List's. */
export interface ListRenderItemInfo<T> {
  item: T;
  /**
   * The item's index in `data` when the row rendered. A row re-renders when its item (or
   * `extraData`) changes, not when rows are inserted around it, so read `getIndex()` for the
   * current index in side effects.
   */
  index: number;
  /** The item's current index in `data`. */
  getIndex: () => number;
  /** Always "Cell". FlashList's other targets (sticky header, measurement) do not exist here. */
  target: "Cell";
  extraData: unknown;
}

/** A row's visibility, as FlashList and Legend List report it. */
export interface ViewToken<T> {
  item: T;
  key: string;
  index: number;
  isViewable: boolean;
}

export interface ViewabilityConfig {
  /** Percent (0-100) of an item that must be visible to count. Needs every row's size; otherwise any visible pixel counts. */
  itemVisiblePercentThreshold?: number;
  /** Percent (0-100) of the viewport an item must cover to count. Needs every row's size. */
  viewAreaCoveragePercentThreshold?: number;
}

export interface ScrollToIndexParams {
  index: number;
  animated?: boolean;
  /** 0 places the item at the top of the (padded) viewport, 1 at the bottom, 0.5 centers it. */
  viewPosition?: number;
  /** Points subtracted from the target offset. Only applied when every row's size is known. */
  viewOffset?: number;
}

/** The ref of a List. Method names and parameters follow FlashList v2 and Legend List. */
export interface ListRef<T = unknown> {
  scrollToOffset(params: { offset: number; animated?: boolean }): void;
  scrollToIndex(params: ScrollToIndexParams): Promise<void>;
  scrollToItem(params: { item: T; animated?: boolean; viewPosition?: number; viewOffset?: number }): void;
  scrollToEnd(params?: { animated?: boolean }): void;
  scrollToTop(params?: { animated?: boolean }): void;
  /** The latest scroll metrics, Legend List's `getState()` subset. */
  getState(): {
    scroll: number;
    scrollLength: number;
    contentLength: number;
    isAtStart: boolean;
    isAtEnd: boolean;
    start: number;
    end: number;
  };
}

type Renderable = ComponentType<any> | ReactElement | null | undefined;

/** Padding of the scrolling content, the subset of a style that applies to a native list. */
export interface ListContentContainerStyle {
  padding?: number;
  paddingHorizontal?: number;
  paddingVertical?: number;
  paddingTop?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  paddingRight?: number;
}

/** Props shared by both forms of List. */
interface ListCommonProps<T> extends Omit<
  NitroListProps<Record<string, unknown>>,
  "dataSource" | "renderers" | "onScroll" | "anchorItem" | "contentPadding" | "refreshControl"
> {
  ref?: Ref<ListRef<T>>;
  /** Called on scroll and when the content size changes. */
  onScroll?: (event: ListScrollEvent) => void;
  /**
   * flyck extra: called after each row bind with its duration on the UI thread and whether it
   * created the row's native views. For profiling; binds are timed only while it is set.
   */
  onBind?: (info: ListBindInfo) => void;
  /**
   * flyck extra, iOS: cells the list prepares ahead for each row type in the data that has fewer,
   * so the first row of a type to scroll in (a photo in a chat of text) does not pay its first-use
   * cost (6-16 ms in a Release build) inside the frame that shows it. While the list is idle, it
   * renders the nearest offscreen row of the type into a spare cell. Default 1; 0 turns it off;
   * at most 4. Android ignores it: a type's first bind costs no more there than any other.
   */
  prewarmRowsPerType?: number;
  /**
   * flyck extra: the list feeds the shared frame scheduler (row binds over the frame budget at the
   * display's refresh rate, memory warnings) and gives way under its pressure: native render-ahead
   * shrinks, prewarming stops at critical pressure and viewability callbacks wait for a frame
   * slice. Binds are timed for it (two clock reads each). Default true.
   */
  adaptToPressure?: boolean;
  /** Called once with how long the first rows took to appear after mount. */
  onLoad?: (info: { elapsedTimeInMs: number }) => void;
  onEndReached?: (info: { distanceFromEnd: number }) => void;
  /** In visible lengths. Default 0.5. */
  onEndReachedThreshold?: number | null;
  onStartReached?: (info: { distanceFromStart: number }) => void;
  /** In visible lengths. Default 0.5. */
  onStartReachedThreshold?: number | null;
  /** Keeps the newest row in view as rows arrive, while the reader is at the end. Legend List's name. */
  maintainScrollAtEnd?: boolean | { animated?: boolean };
  /** In visible lengths. Default 0.1. */
  maintainScrollAtEndThreshold?: number;
  /**
   * FlashList v2's object. The native list always keeps the reading position when rows change
   * above the viewport (`disabled` is not supported). `autoscrollToBottomThreshold` turns on
   * `maintainScrollAtEnd` with that threshold, and `startRenderingFromBottom` is `initialScrollAtEnd`.
   */
  maintainVisibleContentPosition?: {
    autoscrollToBottomThreshold?: number;
    startRenderingFromBottom?: boolean;
  };
  /** Starts at the last row. Legend List's name. */
  initialScrollAtEnd?: boolean;
  /** Pushes rows to the bottom while they are shorter than the list (a short chat). Vertical lists. */
  alignItemsAtEnd?: boolean;
  onViewableItemsChanged?: (info: { viewableItems: ViewToken<T>[]; changed: ViewToken<T>[] }) => void;
  viewabilityConfig?: ViewabilityConfig | null;
  refreshing?: boolean | null;
  onRefresh?: (() => void) | null;
  progressViewOffset?: number;
  /** flyck extra: tint of the native refresh indicator. */
  refreshTintColor?: NonNullable<NitroListProps<unknown>["refreshControl"]>["tintColor"];
  contentContainerStyle?: ListContentContainerStyle;
  /** Not supported natively; a dev warning suggests maintainScrollAtEnd/initialScrollAtEnd/alignItemsAtEnd. */
  inverted?: boolean | null;
  /** @deprecated Use `contentContainerStyle` (`paddingTop`, …). */
  contentPadding?: NitroListProps<unknown>["contentPadding"];
  /** @deprecated Use `refreshing`, `onRefresh`, `progressViewOffset` and `refreshTintColor`. */
  refreshControl?: NitroListProps<unknown>["refreshControl"];
}

/** The FlashList / Legend List form: an array and a render function. */
export interface ListDataProps<T> extends ListCommonProps<T> {
  data: readonly T[] | null | undefined;
  renderItem: (info: ListRenderItemInfo<T>) => ReactNode;
  /** Defaults to `item.id`, then `item.key`, then the index. */
  keyExtractor?: (item: T, index: number) => string;
  /** Rows of one type share a native recycling pool. */
  getItemType?: (item: T, index: number, extraData?: unknown) => string | number | undefined;
  /**
   * flyck extra (Legend List's name): the item's exact scroll-axis size in points. When every row
   * has one (header, footer and separators included), layout uses no estimates at all.
   */
  getFixedItemSize?: (item: T, index: number, type: string | number | undefined) => number | undefined;
  /** Re-renders visible rows when it changes. */
  extraData?: unknown;
  initialScrollIndex?: number | { index: number; viewPosition?: number } | null;
  ListHeaderComponent?: Renderable;
  ListFooterComponent?: Renderable;
  ListEmptyComponent?: Renderable;
  ItemSeparatorComponent?: ComponentType<{ leadingItem: T; trailingItem: T }> | null;
  /**
   * Indices in `data` of rows that stick to the top once scrolled past (section headers), each
   * until the next pushes it out. Vertical lists. FlashList's and React Native's prop.
   */
  stickyHeaderIndices?: readonly number[];
  /** flyck extra: exact sizes of the header, footer and separator, for `getFixedItemSize` lists. */
  headerSize?: number;
  footerSize?: number;
  itemSeparatorSize?: number;
  dataSource?: never;
  renderers?: never;
}

/**
 * NitroUI's form: a `ListDataSource` and a renderer per row type. Still supported, for lists that
 * mutate rows in place or need per-type renderers; the shared props work in both forms.
 */
export interface ListSourceProps<Types> extends ListCommonProps<ListSourceItem<Types>> {
  dataSource: ListDataSource<Types>;
  renderers: ListRenderers<Types>;
  /** flyck extra: aligns a row in the viewport until the user drags. */
  anchorItem?: NitroListProps<Types>["anchorItem"];
  data?: never;
  renderItem?: never;
}

type ListSourceItem<Types> = ReturnType<ListDataSource<Types>["getItem"]>;

/** Props for {@linkcode List}: the FlashList / Legend List form, or NitroUI's data-source form. */
export type ListProps<T> = ListDataProps<T> | ListSourceProps<T>;

export type { ListRenderers } from "nitro-ui-renderer";

/**
 * One row bind, as {@linkcode ListProps.onBind} reports it. Declared here rather than imported:
 * the type comes from flyck's Nitro UI patch, and apps on stock Nitro UI must still type-check.
 */
export interface ListBindInfo {
  readonly type: string;
  readonly index: number;
  /** React render, commit and native view updates of the bind, in milliseconds. */
  readonly durationMs: number;
  /** The bind mounted the row into a new cell, creating its native views, rather than updating a recycled one. */
  readonly created: boolean;
}

// ---------------------------------------------------------------------------------------------
// useRecyclingState
// ---------------------------------------------------------------------------------------------

const RowKey = createContext<string | undefined>(undefined);

/**
 * Like `useState`, but resets to its initial value when the recycled cell shows another item.
 * Legend List's hook; only for rows of the `data` form of List.
 */
export function useRecyclingState<S>(initial: S | (() => S)): readonly [S, Dispatch<SetStateAction<S>>] {
  const key = useContext(RowKey);
  const [state, setState] = useState(initial);
  const bound = useRef(key);
  if (bound.current !== key) {
    bound.current = key;
    const reset = typeof initial === "function" ? (initial as () => S)() : initial;
    setState(reset);
    return [reset, setState] as const;
  }
  return [state, setState] as const;
}

// ---------------------------------------------------------------------------------------------
// The data form: an internal data source
// ---------------------------------------------------------------------------------------------

const HEADER = "__flyckHeader";
const FOOTER = "__flyckFooter";
const EMPTY = "__flyckEmpty";

type Row<T> = { value: T; sep: boolean; next: T | undefined };
type Slot = { node: Renderable };

function renderable(node: Renderable): ReactNode {
  if (node === null || node === undefined) return null;
  if (isValidElement(node)) return node;
  return createElement(node as ComponentType);
}

function sameArray(a: readonly unknown[], b: readonly unknown[]) {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}

/** The index of the one item `next` adds at either end of `previous`, or -1. */
function oneAdded(previous: readonly unknown[], next: readonly unknown[]): number {
  if (next.length !== previous.length + 1) return -1;
  let appended = true;
  for (let index = 0; index < previous.length; index++) {
    if (previous[index] !== next[index]) {
      appended = false;
      break;
    }
  }
  if (appended) return previous.length;
  for (let index = 0; index < previous.length; index++) {
    if (previous[index] !== next[index + 1]) return -1;
  }
  return 0;
}

/** Whether defaultKey finds the item's own id or key rather than falling back to its index. */
function ownKey(item: unknown): boolean {
  if (item === null || typeof item !== "object") return false;
  const record = item as { id?: unknown; key?: unknown };
  const usable = (value: unknown) => typeof value === "string" || typeof value === "number";
  return usable(record.id) || usable(record.key);
}

function defaultKey(item: unknown, index: number): string {
  if (item !== null && typeof item === "object") {
    const record = item as { id?: unknown; key?: unknown };
    if (typeof record.id === "string" || typeof record.id === "number") return String(record.id);
    if (typeof record.key === "string" || typeof record.key === "number") return String(record.key);
  }
  return String(index);
}

const sameRow = (a: { data: unknown; height?: number; width?: number }, b: typeof a) => {
  if (a.height !== b.height || a.width !== b.width) return false;
  const x = a.data as Row<unknown> | Slot;
  const y = b.data as Row<unknown> | Slot;
  if ("node" in x) return x.node === (y as Slot).node;
  const r = y as Row<unknown>;
  return x.value === r.value && x.sep === r.sep && x.next === r.next;
};
/** Every row type, including those getItemType makes up later, compares the same way. */
const anyType = new Proxy({}, { get: () => sameRow });

function DataList<T>(props: ListDataProps<T>) {
  const {
    data,
    renderItem,
    keyExtractor,
    getItemType,
    getFixedItemSize,
    extraData,
    initialScrollIndex,
    ListHeaderComponent,
    ListFooterComponent,
    ListEmptyComponent,
    ItemSeparatorComponent,
    headerSize,
    footerSize,
    itemSeparatorSize,
    stickyHeaderIndices,
    ...rest
  } = props;
  const [source] = useState(
    () => new ListDataSource<Record<string, unknown>>({ isContentEqualByType: anyType as never }),
  );
  const items = data ?? [];
  const leading = ListHeaderComponent ? 1 : 0;
  const offsetRef = useRef(leading);
  offsetRef.current = leading;
  const dataRef = useRef(items);
  dataRef.current = items;

  const horizontal = rest.horizontal === true;
  const sized = (size: number | undefined) =>
    size === undefined ? {} : horizontal ? { width: size } : { height: size };

  type SourceRow = { type: string; key: string; data: unknown; width?: number; height?: number };
  /** Set when a row's key was made unique with its index: such keys move with their rows' indices. */
  let duplicate = false;
  const makeRow = (value: T, index: number, sep: boolean, next: T | undefined, seen: Set<string>): SourceRow => {
    const kind = getItemType?.(value, index, extraData);
    const type = `t:${kind ?? ""}`;
    let key = keyExtractor ? keyExtractor(value, index) : defaultKey(value, index);
    if (seen.has(key)) {
      if (DEV) console.warn(`[List] Duplicate key "${key}" at index ${index}; keys must be unique.`);
      key = `${key}#${index}`;
      duplicate = true;
    }
    seen.add(key);
    let size = getFixedItemSize?.(value, index, kind);
    if (size !== undefined && sep) size += itemSeparatorSize ?? 0;
    const row: Row<T> = { value, sep, next };
    // Avoid a temporary size object and an object spread for every row in the initial snapshot.
    if (size === undefined) return { type, key, data: row };
    return horizontal ? { type, key, data: row, width: size } : { type, key, data: row, height: size };
  };

  // What the last render's rows were built from. The rows themselves live in the data source: a
  // copy kept here was copied again for every appended message (10,000 rows in a chat).
  type Built = { items: readonly T[]; seen: Set<string>; config: readonly unknown[]; duplicate: boolean };
  const built = useRef<Built>(undefined);
  const config = [
    extraData,
    ListHeaderComponent,
    ListFooterComponent,
    ListEmptyComponent,
    ItemSeparatorComponent,
    headerSize,
    footerSize,
    itemSeparatorSize,
    horizontal,
  ] as const;
  // Each callback receives the index. Only default row metadata can survive a shift unchanged.
  const canShift = keyExtractor === undefined && getItemType === undefined && getFixedItemSize === undefined;
  const previous = built.current;
  /** Every row, when this render rebuilt them all (always the first render). */
  let rows: SourceRow[] | undefined;
  if (previous === undefined || previous.items !== items || !sameArray(previous.config, config)) {
    // One item added at either end, everything else the same (a chat message, a new first row):
    // build that row alone and insert it, instead of rebuilding and re-diffing every row. Rows
    // already built keep their key, type and size; pass `extraData` to rebuild them all.
    const added = previous === undefined ? -1 : oneAdded(previous.items, items);
    // A prepend shifts every row after it: only rows keyed by their own id or key can stay.
    const row =
      previous !== undefined &&
      added >= 0 &&
      ItemSeparatorComponent == null &&
      previous.items.length > 0 &&
      !previous.duplicate &&
      (added > 0 || (canShift && previous.items.every(ownKey))) &&
      sameArray(previous.config, config)
        ? makeRow(items[added] as T, added, false, undefined, previous.seen)
        : undefined;
    if (row !== undefined && !duplicate) {
      built.current = { items, seen: previous!.seen, config, duplicate: false };
      source.insertItem(added + leading, row as never, false);
    } else if (previous === undefined || !sameArray(previous.config, config) || !patchRows(previous)) {
      // Rebuilt; replaceData keeps a retained row's version when it compares equal, so only new or
      // changed rows bind again. The source publishes synchronously to the native list.
      const list: SourceRow[] = [];
      if (ListHeaderComponent)
        list.push({ type: HEADER, key: "h", data: { node: ListHeaderComponent }, ...sized(headerSize) });
      if (items.length === 0 && ListEmptyComponent) {
        list.push({ type: EMPTY, key: "e", data: { node: ListEmptyComponent } });
      }
      const seen = new Set<string>();
      for (let index = 0; index < items.length; index++) {
        const sep = ItemSeparatorComponent != null && index < items.length - 1;
        list.push(makeRow(items[index] as T, index, sep, sep ? items[index + 1] : undefined, seen));
      }
      if (ListFooterComponent)
        list.push({ type: FOOTER, key: "f", data: { node: ListFooterComponent }, ...sized(footerSize) });
      rows = list;
      built.current = { items, seen, config, duplicate };
      source.replaceData(rows as never);
    }
  }

  /**
   * Builds only the rows between the unchanged start and end of `data` (compared by identity) and
   * reuses the rows already in the source for the rest: a row changed, removed, inserted or moved
   * in a 10,000-row list calls keyExtractor, getItemType and getFixedItemSize for the rows between
   * those ends, not for every row. False when the change needs every row rebuilt.
   */
  function patchRows(previous: Built): boolean {
    const before = previous.items;
    // The empty component comes and goes, and index-made keys move: rebuild those.
    if (before.length === 0 || items.length === 0 || previous.duplicate) return false;
    const entries = source.getSnapshot().entries as unknown as readonly { item: SourceRow }[];
    const trailing = ListFooterComponent ? 1 : 0;
    if (entries.length !== leading + before.length + trailing) return false;
    const limit = Math.min(before.length, items.length);
    let start = 0;
    while (start < limit && Object.is(before[start], items[start])) start++;
    let tail = 0;
    while (tail < limit - start && Object.is(before[before.length - 1 - tail], items[items.length - 1 - tail])) tail++;
    if (start === before.length && start === items.length) {
      // Same items in a new array: nothing to send.
      built.current = { ...previous, items };
      return true;
    }
    // The row before the change separates it from the next item, which may have changed.
    if (ItemSeparatorComponent != null && start > 0) start--;
    const shift = items.length - before.length;
    // Rows after the change keep their keys. A key that falls back to the index would move.
    if (shift !== 0 && !canShift) tail = 0;
    if (shift !== 0 && tail > 0) {
      for (let index = items.length - tail; index < items.length; index++) if (!ownKey(items[index])) return false;
    }
    const seen = previous.seen;
    const removedEnd = before.length - tail;
    for (let index = start; index < removedEnd; index++) seen.delete(entries[leading + index]!.item.key);
    const next: SourceRow[] = [];
    for (let index = 0; index < leading + start; index++) next.push(entries[index]!.item);
    for (let index = start; index < items.length - tail; index++) {
      const sep = ItemSeparatorComponent != null && index < items.length - 1;
      next.push(makeRow(items[index] as T, index, sep, sep ? items[index + 1] : undefined, seen));
    }
    // A duplicate key in the new rows was made unique with its index: rebuild with a fresh key set.
    if (duplicate) return false;
    for (let index = leading + removedEnd; index < entries.length; index++) next.push(entries[index]!.item);
    built.current = { items, seen, config, duplicate: false };
    source.replaceData(next as never);
    return true;
  }

  const renderers = useMemo(() => {
    const Separator = ItemSeparatorComponent;
    const slot = ({ item }: { item: { data: unknown } }) => renderable((item.data as Slot).node);
    const row = (info: { item: { key: string; data: unknown }; getIndex(): number }) => {
      const data = info.item.data as Row<T>;
      const getIndex = () => info.getIndex() - offsetRef.current;
      const content = renderItem({ item: data.value, index: getIndex(), getIndex, target: "Cell", extraData });
      return createElement(
        RowKey.Provider,
        { value: info.item.key },
        content,
        data.sep && Separator
          ? createElement(Separator, { leadingItem: data.value, trailingItem: data.next as T })
          : null,
      );
    };
    return new Proxy({} as Record<string, unknown>, {
      get: (_, type) => (type === HEADER || type === FOOTER || type === EMPTY ? slot : row),
    }) as ListRenderers<Record<string, unknown>>;
  }, [renderItem, extraData, ItemSeparatorComponent]);

  const initialAnchor = useMemo(() => {
    if (initialScrollIndex === null || initialScrollIndex === undefined) return undefined;
    const target = typeof initialScrollIndex === "number" ? { index: initialScrollIndex } : initialScrollIndex;
    const row = rows?.[target.index + leading];
    return row ? { type: row.type, key: row.key, alignment: target.viewPosition ?? 0 } : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial only
  }, []);

  const toUser = useCallback((listIndex: number, entry: { key: string; data: unknown; type: string }) => {
    if (entry.type === HEADER || entry.type === FOOTER || entry.type === EMPTY) return undefined;
    return { item: (entry.data as Row<T>).value, key: entry.key, index: listIndex - offsetRef.current };
  }, []);

  return (
    <SourceList<Record<string, unknown>, T>
      {...(rest as ListCommonProps<T>)}
      dataSource={source}
      renderers={renderers}
      anchorItem={initialAnchor}
      leading={offsetRef}
      stickyListIndices={stickyHeaderIndices}
      toUser={toUser}
      indexOfItem={(item) => dataRef.current.indexOf(item)}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// The shared core: metrics, edges, viewability, ref
// ---------------------------------------------------------------------------------------------

type Metrics = { offset: number; content: number; viewport: number; first: number; last: number };
type SourceEntry = { id: string; item: { key: string; type: string; data: unknown; width?: number; height?: number } };

interface CoreProps<Types, T> extends ListCommonProps<T> {
  dataSource: ListDataSource<Types>;
  renderers: ListRenderers<Types>;
  anchorItem?: NitroListProps<Types>["anchorItem"];
  leading?: { current: number };
  /** Data indices of sticky rows; `leading` is added. */
  stickyListIndices?: readonly number[];
  toUser?: (listIndex: number, entry: SourceEntry["item"]) => { item: T; key: string; index: number } | undefined;
  indexOfItem?: (item: T) => number;
}

function padding(style: ListContentContainerStyle | undefined, legacy: NitroListProps<unknown>["contentPadding"]) {
  if (style === undefined) return legacy;
  const all = style.padding ?? 0;
  return {
    top: style.paddingTop ?? style.paddingVertical ?? all,
    bottom: style.paddingBottom ?? style.paddingVertical ?? all,
    left: style.paddingLeft ?? style.paddingHorizontal ?? all,
    right: style.paddingRight ?? style.paddingHorizontal ?? all,
  };
}

/** The row type as the app named it: the data form prefixes `getItemType`'s value. */
function rowTypeName(type: string) {
  if (type === HEADER) return "ListHeaderComponent";
  if (type === FOOTER) return "ListFooterComponent";
  if (type === EMPTY) return "ListEmptyComponent";
  if (type.startsWith("t:")) return type.length > 2 ? type.slice(2) : "(no getItemType)";
  return type;
}

/** Native render-ahead reach by pressure level: all of it, half, none. */
const RENDER_AHEAD_SCALE = [1, 0.5, 0] as const;
/** No display refreshes faster, so a bind under this budget is never slow and skips the rate read. */
const FASTEST_BUDGET_MS = 1000 / 240;

let warnedInverted = false;
const nextFrame = (run: () => void) =>
  typeof requestAnimationFrame === "function" ? requestAnimationFrame(run) : setTimeout(run, 16);

function SourceList<Types, T>(props: CoreProps<Types, T>) {
  const {
    ref,
    dataSource,
    onScroll,
    onLoad,
    onEndReached,
    // Read thresholds and viewability from latestProps, and keep them out of nitroProps.
    onEndReachedThreshold: _onEndReachedThreshold,
    onStartReached,
    onStartReachedThreshold: _onStartReachedThreshold,
    maintainScrollAtEnd,
    maintainScrollAtEndThreshold,
    maintainVisibleContentPosition,
    initialScrollAtEnd,
    alignItemsAtEnd,
    onViewableItemsChanged,
    viewabilityConfig: _viewabilityConfig,
    refreshing,
    onRefresh,
    progressViewOffset,
    refreshTintColor,
    contentContainerStyle,
    contentPadding,
    refreshControl,
    inverted,
    anchorItem,
    leading,
    stickyListIndices,
    toUser,
    indexOfItem,
    onBind,
    prewarmRowsPerType,
    adaptToPressure = true,
    ...nitroProps
  } = props;
  if (DEV && inverted && !warnedInverted) {
    warnedInverted = true;
    console.warn(
      "[List] `inverted` is not supported. For a chat use `maintainScrollAtEnd`, `initialScrollAtEnd` and `alignItemsAtEnd` with data in reading order.",
    );
  }
  const horizontal = nitroProps.horizontal === true;
  const [handle] = useState<Handle>(() => ({ current: undefined }));
  const [monitor] = useState(() =>
    DEV ? createBindMonitor({ refreshRate: () => handle.current?.refreshRate, displayType: rowTypeName }) : undefined,
  );
  const [mount] = useState(() => performance.now());
  const [scheduler] = useState(getFrameScheduler);
  const metrics = useRef<Metrics>({ offset: 0, content: 0, viewport: 0, first: -1, last: -1 });
  const latestProps = useRef(props);
  latestProps.current = props;
  const edges = useRef({ end: false, endContent: -1, start: false, startContent: -1, loaded: false });
  const viewable = useRef(new Map<string, ViewToken<T>>());
  const atEnd = useRef(false);
  const flip = useRef(false);
  const [alignPad, setAlignPad] = useState(0);
  const basePadding = padding(contentContainerStyle, contentPadding);

  const autoscroll = maintainVisibleContentPosition?.autoscrollToBottomThreshold;
  const keepAtEnd =
    maintainScrollAtEnd !== undefined && maintainScrollAtEnd !== false ? true : autoscroll !== undefined;
  const endThreshold = maintainScrollAtEndThreshold ?? autoscroll ?? 0.1;

  const entries = () => dataSource.getSnapshot().entries as unknown as readonly SourceEntry[];
  const lead = () => (horizontal ? (basePadding?.left ?? 0) : (basePadding?.top ?? 0) + alignPadRef.current);
  const alignPadRef = useRef(alignPad);
  alignPadRef.current = alignPad;

  /** Starts and sizes of every row when all declare one, else undefined. Cached per snapshot. */
  const layoutCache = useRef<{ entries: unknown; horizontal?: boolean; starts?: number[] }>({ entries: undefined });
  const declared = () => {
    const list = entries();
    if (layoutCache.current.entries !== list || layoutCache.current.horizontal !== horizontal) {
      let starts: number[] | undefined = [];
      let at = 0;
      for (const entry of list) {
        const size = horizontal ? entry.item.width : entry.item.height;
        if (size === undefined) {
          starts = undefined;
          break;
        }
        starts.push(at);
        at += size;
      }
      starts?.push(at);
      layoutCache.current = { entries: list, horizontal, starts };
    }
    return layoutCache.current.starts;
  };

  const pinToEnd = () => {
    const list = entries();
    const last = list[list.length - 1];
    if (last === undefined) return;
    flip.current = !flip.current;
    handle.current?.setAnchorItemId?.(last.id, flip.current ? 0.999999 : 1);
  };

  // maintainScrollAtEnd: a commit that arrives while the reader is at the end pins the new last row.
  useEffect(() => {
    if (!keepAtEnd) return;
    return dataSource.subscribe(() => {
      if (atEnd.current) pinToEnd();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataSource, keepAtEnd]);

  // Without percentage thresholds the native range fully determines membership for a snapshot.
  const lastRange = useRef<{ entries: readonly SourceEntry[]; first: number; last: number } | undefined>(undefined);
  const updateViewability = (m: Metrics) => {
    const callback = latestProps.current.onViewableItemsChanged;
    if (!callback || !toUser) return;
    const list = entries();
    const config = latestProps.current.viewabilityConfig;
    const threshold =
      config?.itemVisiblePercentThreshold !== undefined || config?.viewAreaCoveragePercentThreshold !== undefined;
    const range = lastRange.current;
    if (!threshold && range?.entries === list && range.first === m.first && range.last === m.last) return;
    lastRange.current = threshold ? undefined : { entries: list, first: m.first, last: m.last };
    const starts = threshold ? declared() : undefined;
    const visible = new Map<string, ViewToken<T>>();
    const top = lead();
    const consider = (index: number) => {
      const entry = list[index];
      if (entry === undefined) return;
      if (starts && config) {
        const start = top + starts[index]! - m.offset;
        const size = starts[index + 1]! - starts[index]!;
        const shown = Math.max(0, Math.min(start + size, m.viewport) - Math.max(start, 0));
        if (shown <= 0) return;
        if (
          config.itemVisiblePercentThreshold !== undefined &&
          size > 0 &&
          (shown / size) * 100 < config.itemVisiblePercentThreshold
        )
          return;
        if (
          config.viewAreaCoveragePercentThreshold !== undefined &&
          m.viewport > 0 &&
          (shown / m.viewport) * 100 < config.viewAreaCoveragePercentThreshold
        )
          return;
      }
      const user = toUser(index, entry.item);
      if (user) visible.set(user.key, { ...user, isViewable: true });
    };
    if (m.first >= 0) for (let index = m.first; index <= m.last; index++) consider(index);
    const changed: ViewToken<T>[] = [];
    for (const [key, token] of visible) if (!viewable.current.has(key)) changed.push(token);
    for (const [key, token] of viewable.current) if (!visible.has(key)) changed.push({ ...token, isViewable: false });
    viewable.current = visible;
    if (changed.length > 0) callback({ viewableItems: [...visible.values()], changed });
  };

  // Under pressure, viewability waits for a frame slice and runs once for the latest metrics.
  const deferredViewability = useRef<{ metrics: Metrics; cancel: () => void } | undefined>(undefined);
  const scheduleViewability = (m: Metrics) => {
    if (!latestProps.current.onViewableItemsChanged) return;
    const pending = deferredViewability.current;
    if (pending !== undefined) {
      pending.metrics = m;
      return;
    }
    if (latestProps.current.adaptToPressure === false || scheduler.pressure() === 0) return updateViewability(m);
    const entry = { metrics: m, cancel: () => {} };
    deferredViewability.current = entry;
    entry.cancel = scheduler.schedule(
      () => {
        deferredViewability.current = undefined;
        updateViewability(entry.metrics);
      },
      { label: "list.viewability" },
    );
  };
  useEffect(() => () => deferredViewability.current?.cancel(), []);

  const handleScroll = useCallback(
    (raw: ScrollEvent) => {
      const event = raw as ListScrollEvent;
      const current = latestProps.current;
      const offset = horizontal ? event.contentOffset.x : event.contentOffset.y;
      const content = event.contentSize ? (horizontal ? event.contentSize.width : event.contentSize.height) : 0;
      const viewport = event.layoutMeasurement
        ? horizontal
          ? event.layoutMeasurement.width
          : event.layoutMeasurement.height
        : 0;
      const m: Metrics = {
        offset,
        content,
        viewport,
        first: event.firstVisibleIndex ?? -1,
        last: event.lastVisibleIndex ?? -1,
      };
      metrics.current = m;
      current.onScroll?.(event);
      if (viewport <= 0) return;
      const fromEnd = content - offset - viewport;
      atEnd.current = fromEnd <= viewport * endThreshold;
      const flags = edges.current;
      if (!flags.loaded && m.first >= 0) {
        flags.loaded = true;
        current.onLoad?.({ elapsedTimeInMs: performance.now() - mount });
      }
      if (content > 0) {
        const endLimit = viewport * (current.onEndReachedThreshold ?? 0.5);
        if (fromEnd <= endLimit) {
          if (!flags.end || flags.endContent !== content) {
            flags.end = true;
            flags.endContent = content;
            current.onEndReached?.({ distanceFromEnd: fromEnd });
          }
        } else flags.end = false;
        const startLimit = viewport * (current.onStartReachedThreshold ?? 0.5);
        if (offset <= startLimit) {
          if (!flags.start || flags.startContent !== content) {
            flags.start = true;
            flags.startContent = content;
            current.onStartReached?.({ distanceFromStart: offset });
          }
        } else flags.start = false;
      }
      if (current.alignItemsAtEnd && !horizontal) {
        const rows = content - alignPadRef.current;
        const next = Math.max(0, Math.floor(viewport - rows));
        if (Math.abs(next - alignPadRef.current) >= 1) setAlignPad(next);
      } else if (alignPadRef.current !== 0) setAlignPad(0);
      scheduleViewability(m);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [horizontal, dataSource, endThreshold, basePadding?.left, basePadding?.top, toUser],
  );

  const handleBind = useCallback(
    (info: ListBindInfo) => {
      monitor?.record(info);
      // Binds that created native views are mount costs, as in the monitor: only updates count.
      if (latestProps.current.adaptToPressure !== false && !info.created) {
        // A bind that may be slow reads the rate now: the display can switch between 60 and 120 Hz.
        if (info.durationMs > FASTEST_BUDGET_MS) scheduler.setRefreshRate(handle.current?.refreshRate);
        scheduler.reportWork(info.durationMs);
      }
      latestProps.current.onBind?.(info);
    },
    [monitor, scheduler, handle],
  );

  const scrollToIndex = (params: ScrollToIndexParams) => {
    const list = entries();
    const listIndex = params.index + (leading?.current ?? 0);
    const entry = list[listIndex];
    if (entry === undefined) return Promise.resolve();
    const starts = declared();
    const m = metrics.current;
    const position = params.viewPosition ?? 0;
    if (starts && m.viewport > 0) {
      const size = starts[listIndex + 1]! - starts[listIndex]!;
      const pad = horizontal
        ? (basePadding?.left ?? 0) + (basePadding?.right ?? 0)
        : (basePadding?.top ?? 0) + (basePadding?.bottom ?? 0);
      const offset =
        starts[listIndex]! + alignPadRef.current - position * (m.viewport - pad - size) - (params.viewOffset ?? 0);
      handle.current?.scrollToOffset?.(offset, params.animated ?? true);
    } else {
      // Sizes unknown: the native anchor places the row once it is laid out, without animation.
      handle.current?.setAnchorItemId?.(entry.id, position);
    }
    // Resolves after the next frame, when the native list has moved.
    return new Promise<void>((resolve) => nextFrame(() => resolve()));
  };

  useImperativeHandle(ref, (): ListRef<T> => ({
    scrollToOffset: ({ offset, animated }) => handle.current?.scrollToOffset?.(offset, animated ?? true),
    scrollToIndex,
    scrollToItem: ({ item, ...rest }) => {
      const index = indexOfItem?.(item) ?? -1;
      if (index >= 0) void scrollToIndex({ index, ...rest });
    },
    scrollToEnd: (params) => {
      const m = metrics.current;
      if (params?.animated && m.viewport > 0)
        handle.current?.scrollToOffset?.(Math.max(0, m.content - m.viewport), true);
      else pinToEnd();
    },
    scrollToTop: (params) => handle.current?.scrollToOffset?.(0, params?.animated ?? true),
    getState: () => {
      const m = metrics.current;
      return {
        scroll: m.offset,
        scrollLength: m.viewport,
        contentLength: m.content,
        isAtStart: m.offset <= 0,
        isAtEnd: m.content - m.offset - m.viewport <= 1,
        start: m.first,
        end: m.last,
      };
    },
  }));

  // Sticky rows go to the native list by id, so they follow the rows through inserts.
  const stickyIds: string[] = [];
  if (stickyListIndices !== undefined && stickyListIndices.length > 0 && !horizontal) {
    const list = entries();
    const shift = leading?.current ?? 0;
    for (const index of [...stickyListIndices].sort((a, b) => a - b)) {
      const entry = list[index + shift];
      if (entry !== undefined) stickyIds.push(entry.id);
    }
  }
  const prewarm = prewarmRowsPerType ?? 1;
  const prewarmRef = useRef(prewarm);
  prewarmRef.current = prewarm;
  const adaptRef = useRef(adaptToPressure);
  adaptRef.current = adaptToPressure;
  // The native defaults are 1 and 1: only a change needs a call.
  const sent = useRef({ prewarm: 1, scale: 1 });
  /** Sends the prewarm count and render-ahead scale for the current pressure. */
  const syncRenderAhead = useCallback(() => {
    const native = handle.current;
    if (native === undefined) return;
    const level: PressureLevel = adaptRef.current ? scheduler.pressure() : 0;
    const scale = RENDER_AHEAD_SCALE[level];
    const count = level === 2 ? 0 : level === 1 ? Math.min(prewarmRef.current, 1) : prewarmRef.current;
    if (sent.current.prewarm !== count) {
      sent.current.prewarm = count;
      native.setPrewarmRowsPerType?.(count);
    }
    if (sent.current.scale !== scale) {
      sent.current.scale = scale;
      native.setRenderAheadScale?.(scale);
    }
  }, [handle, scheduler]);
  useLayoutEffect(syncRenderAhead, [syncRenderAhead, prewarm, adaptToPressure]);
  useLayoutEffect(() => {
    if (!adaptToPressure) return;
    scheduler.setRefreshRate(handle.current?.refreshRate);
    const unsubscribe = scheduler.subscribe(syncRenderAhead);
    const native = handle.current;
    // The native list has released its spare cells by now; the scheduler spreads the word.
    native?.setOnMemoryPressure?.((level) => scheduler.reportPressure("memory", level >= 2 ? 2 : 1));
    return () => {
      unsubscribe();
      native?.setOnMemoryPressure?.(undefined);
    };
  }, [adaptToPressure, handle, scheduler, syncRenderAhead]);

  const stickyKey = stickyIds.join("\u0000");
  const sentSticky = useRef("");
  useLayoutEffect(() => {
    if (sentSticky.current === stickyKey) return;
    sentSticky.current = stickyKey;
    handle.current?.setStickyItemIds?.(stickyIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stickyKey]);

  const startAtEnd = initialScrollAtEnd === true || maintainVisibleContentPosition?.startRenderingFromBottom === true;
  const [initialEnd] = useState(() => {
    if (!startAtEnd) return undefined;
    const list = entries();
    const last = list[list.length - 1];
    return last ? { type: last.item.type, key: last.item.key, alignment: 1 } : undefined;
  });

  const refresh =
    onRefresh != null
      ? { onRefresh, refreshing: refreshing === true, progressViewOffset, tintColor: refreshTintColor }
      : refreshControl;
  const pad = alignPad > 0 ? { ...basePadding, top: (basePadding?.top ?? 0) + alignPad } : basePadding;

  // Keep the subscription stable when an app passes a new inline listener on each render.
  const forwardScroll = useCallback(
    (event: ScrollEvent) => latestProps.current.onScroll?.(event as ListScrollEvent),
    [],
  );
  // A plain list scrolls entirely in native code. Only subscribe when something reads metrics.
  const needsMetrics =
    ref != null ||
    onLoad != null ||
    onStartReached != null ||
    onEndReached != null ||
    onViewableItemsChanged != null ||
    keepAtEnd ||
    alignItemsAtEnd ||
    alignPad !== 0;
  return (
    <NitroList
      {...(nitroProps as object)}
      dataSource={dataSource}
      renderers={props.renderers}
      anchorItem={anchorItem ?? (initialEnd as never)}
      contentPadding={pad}
      refreshControl={refresh as never}
      onScroll={needsMetrics ? handleScroll : onScroll ? forwardScroll : undefined}
      onBind={monitor !== undefined || onBind !== undefined || adaptToPressure ? handleBind : undefined}
      {...{ [FLYCK_NATIVE]: true, [FLYCK_HANDLE]: handle }}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------------------------

/**
 * A recycling native list with FlashList v2 / Legend List props: `data`, `renderItem`,
 * `keyExtractor`, `getItemType`, headers, separators, edge callbacks, viewability and a scroll
 * ref. Native extras: exact layout with `getFixedItemSize`, and the reading position kept when
 * rows are inserted above. NitroUI's `dataSource` + `renderers` form is also accepted.
 */
export function List<T>(props: ListProps<T>) {
  install();
  if ((props as ListSourceProps<T>).dataSource !== undefined) {
    return <SourceList<T, ListSourceItem<T>> {...(props as ListSourceProps<T>)} />;
  }
  return <DataList<T> {...(props as ListDataProps<T>)} />;
}

// ---------------------------------------------------------------------------------------------
// SectionList
// ---------------------------------------------------------------------------------------------

/** A section of a {@linkcode SectionList}. React Native's shape. */
export interface ListSection<T> {
  data: readonly T[];
  /** Defaults to the section's index. */
  key?: string;
  [extra: string]: unknown;
}

type SectionRow<T, S> =
  | { kind: "header"; section: S; sectionIndex: number }
  | { kind: "footer"; section: S; sectionIndex: number }
  | { kind: "item"; item: T; index: number; section: S; sectionIndex: number };

/** Props for {@linkcode SectionList}: React Native's SectionList on flyck's native List. */
export interface SectionListProps<T, S extends ListSection<unknown> = ListSection<T>> extends Omit<
  ListDataProps<T>,
  | "data"
  | "renderItem"
  | "keyExtractor"
  | "getItemType"
  | "getFixedItemSize"
  | "stickyHeaderIndices"
  | "ItemSeparatorComponent"
  | "itemSeparatorSize"
  | "ref"
> {
  sections: readonly S[];
  renderItem: (info: { item: T; index: number; section: S }) => ReactNode;
  renderSectionHeader?: (info: { section: S }) => ReactNode;
  renderSectionFooter?: (info: { section: S }) => ReactNode;
  /** Keeps the current section's header at the top. Default true, as React Native on iOS. */
  stickySectionHeadersEnabled?: boolean;
  keyExtractor?: (item: T, index: number) => string;
  getItemType?: (item: T, index: number) => string | number | undefined;
  /** flyck extra: exact sizes, so layout estimates nothing. */
  getFixedItemSize?: (item: T, index: number, type: string | number | undefined) => number | undefined;
  sectionHeaderSize?: number;
  sectionFooterSize?: number;
  ref?: Ref<ListRef<SectionRow<T, S>>>;
}

/**
 * React Native's SectionList API on flyck's native List: sections are flattened into rows, and
 * section headers stick natively (an overlay cell, no JavaScript per frame) when
 * `stickySectionHeadersEnabled` is on.
 */
export function SectionList<S extends ListSection<unknown>, T = S["data"][number]>(props: SectionListProps<T, S>) {
  const {
    sections,
    renderItem,
    renderSectionHeader,
    renderSectionFooter,
    stickySectionHeadersEnabled = true,
    keyExtractor,
    getItemType,
    getFixedItemSize,
    sectionHeaderSize,
    sectionFooterSize,
    ...rest
  } = props;
  const { rows, sticky } = useMemo(() => {
    const rows: SectionRow<T, S>[] = [];
    const sticky: number[] = [];
    sections.forEach((section, sectionIndex) => {
      if (renderSectionHeader) {
        if (stickySectionHeadersEnabled) sticky.push(rows.length);
        rows.push({ kind: "header", section, sectionIndex });
      }
      section.data.forEach((item, index) => rows.push({ kind: "item", item: item as T, index, section, sectionIndex }));
      if (renderSectionFooter) rows.push({ kind: "footer", section, sectionIndex });
    });
    return { rows, sticky };
  }, [sections, renderSectionHeader, renderSectionFooter, stickySectionHeadersEnabled]);
  const sectionKey = (row: SectionRow<T, S>) => row.section.key ?? String(row.sectionIndex);
  return (
    <List<SectionRow<T, S>>
      {...(rest as Omit<ListDataProps<SectionRow<T, S>>, "data" | "renderItem">)}
      data={rows}
      stickyHeaderIndices={sticky}
      keyExtractor={(row) =>
        row.kind === "item"
          ? `i:${sectionKey(row)}:${keyExtractor ? keyExtractor(row.item, row.index) : defaultKey(row.item, row.index)}`
          : `${row.kind[0]}:${sectionKey(row)}`
      }
      getItemType={(row) =>
        row.kind === "item" ? `item:${getItemType?.(row.item, row.index) ?? ""}` : `__section_${row.kind}`
      }
      getFixedItemSize={
        getFixedItemSize || sectionHeaderSize !== undefined || sectionFooterSize !== undefined
          ? (row) =>
              row.kind === "header"
                ? sectionHeaderSize
                : row.kind === "footer"
                  ? sectionFooterSize
                  : getFixedItemSize?.(row.item, row.index, getItemType?.(row.item, row.index))
          : undefined
      }
      renderItem={({ item: row }) =>
        row.kind === "header"
          ? renderSectionHeader?.({ section: row.section })
          : row.kind === "footer"
            ? renderSectionFooter?.({ section: row.section })
            : renderItem({ item: row.item, index: row.index, section: row.section })
      }
    />
  );
}

/**
 * Makes the newest flyck List act as if a finger were on it (true) or not (false), for device
 * tests, which cannot touch the screen. Not for app code.
 */
export function simulateListTouch(touching: boolean) {
  latest?.simulateTouch?.(touching);
}
