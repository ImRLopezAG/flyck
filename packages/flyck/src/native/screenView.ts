import { tabPath, type NativeLayout } from "./reconciler";
import type { AnyRouteMatch } from "@tanstack/router-core";
import type { OutletEntry, OutletTreeSnapshot } from "../history/outletHistory";

/** The entry a native screen shows; a pending replace keeps showing the entry it replaces. */
export function findEntry(snapshot: OutletTreeSnapshot, nativeKey: string | undefined): OutletEntry | undefined {
  for (const stack of Object.values(snapshot.outlets)) {
    const entry = findInStack(stack, nativeKey);
    if (entry !== undefined) return entry;
  }
  return undefined;
}

/** {@link findEntry} within one outlet's entries. */
export function findInStack(stack: readonly OutletEntry[], nativeKey: string | undefined): OutletEntry | undefined {
  if (nativeKey === undefined) return undefined;
  for (const entry of stack) {
    if (entry.nativeKey === nativeKey) return entry;
    if (entry.replacing?.nativeKey === nativeKey) return entry.replacing;
  }
  return undefined;
}

/**
 * Finds a screen's entry for its options. A screen the router popped stays on screen until native
 * pops it, so it keeps the entry it last had: options computed without it would drop its
 * presentation, as a sheet's detents and dismissal, before native removes it. `owner` is the
 * native route's params, which native keeps for as long as it shows the screen, so the entry is
 * kept for that long however many times the stack changes, and let go with the native route.
 */
export function createEntryFinder() {
  const retained = new WeakMap<object, OutletEntry>();
  let current: readonly OutletEntry[] = [];
  let previous: readonly OutletEntry[] = [];
  return (stack: readonly OutletEntry[], nativeKey: string | undefined, owner?: object): OutletEntry | undefined => {
    if (stack !== current) {
      previous = current;
      current = stack;
    }
    const entry = findInStack(current, nativeKey) ?? findInStack(previous, nativeKey);
    if (owner === undefined) return entry;
    if (entry !== undefined) retained.set(owner, entry);
    return entry ?? retained.get(owner);
  };
}

/** The matches the screen hosting the tabs renders: the focused tab's, or a loaded sibling in the same layout. */
export function hostMatches(snapshot: OutletTreeSnapshot, siblings: readonly string[] = []) {
  const focused = snapshot.outlets[snapshot.focused]?.at(-1);
  if (focused?.matches !== undefined) return focused.matches;
  for (const id of siblings) {
    const loaded = snapshot.outlets[id]?.findLast((entry) => entry.matches !== undefined);
    if (loaded) return loaded.matches;
  }
  return undefined;
}

/**
 * Reads one outlet's entries, keeping the same array while none of them changed. Entries are
 * replaced rather than changed once in the tree, so comparing them by identity is enough.
 */
export function createOutletEntriesReader(tree: { snapshot(): OutletTreeSnapshot }, outlet: string) {
  let last: readonly OutletEntry[] = [];
  return (): readonly OutletEntry[] => {
    const entries = tree.snapshot().outlets[outlet] ?? [];
    if (entries.length === last.length && entries.every((entry, index) => entry === last[index])) return last;
    last = entries;
    return last;
  };
}

/** What a screen renders from the outlet tree; kept by identity while none of it changes. */
export interface ScreenView {
  entry: OutletEntry | undefined;
  status: OutletEntry["status"] | undefined;
  matches: readonly AnyRouteMatch[] | undefined;
}

/**
 * Reads a screen's view of the outlet tree. Entries mutate in place, so a read compares the
 * fields a screen uses, and returns the previous view while none of them changed or once the
 * entry is gone.
 */
export function createScreenViewReader(
  tree: { snapshot(): OutletTreeSnapshot },
  nativeKey: string | undefined,
  groups: readonly string[][] = [],
  layout?: NativeLayout,
) {
  let last: ScreenView | undefined;
  return (): ScreenView => {
    const snapshot = tree.snapshot();
    const entry = findEntry(snapshot, nativeKey);
    // A screen the router popped stays on screen until native pops it, so it keeps what it showed.
    if (entry === undefined && last?.entry !== undefined) return last;
    // The enclosing tab renders the nested layout from its focused descendant's matches.
    const nestedHost =
      entry &&
      layout?.parentsByTab &&
      tabPath(layout, snapshot.focused).some((id) => id !== snapshot.focused && snapshot.outlets[id]?.at(-1) === entry);
    const matches = (
      entry?.host === true || nestedHost
        ? hostMatches(
            snapshot,
            groups.find((tabs) => tabs.includes(snapshot.focused)),
          )
        : entry?.matches
    ) as readonly AnyRouteMatch[] | undefined;
    if (last !== undefined && last.entry === entry && last.status === entry?.status && last.matches === matches) {
      return last;
    }
    last = { entry, status: entry?.status, matches };
    return last;
  };
}
