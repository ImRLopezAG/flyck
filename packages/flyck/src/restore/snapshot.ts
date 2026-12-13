import type { AnyRoute } from "@tanstack/router-core";
import type { OutletEntry, OutletTreeSnapshot } from "../history/outletHistory";

/** `createRouter`'s `restoreState`. */
export interface RestoreStateOptions {
  /** Reopens the app where the user left it after the operating system closed it. */
  enabled: boolean;
  /** Saved state older than this is ignored, and the app starts at its initial route. No limit when unset. */
  maxAgeMs?: number;
}

/** What the operating system kept for a window it closed, and when, in milliseconds since the epoch. */
export interface SavedNavigationState {
  snapshot: string;
  savedAt: number;
}

/** Where routers keep their window's latest snapshot, and find the one the system restored. */
export interface NavigationStateStore {
  save(windowId: string, snapshot: string): void;
  /** The snapshot the system restored at launch; undefined when it restored none. */
  takeRestored(windowId: string): SavedNavigationState | undefined;
}

/**
 * Every outlet's committed screens as hrefs, and the focused tab. The root stack's entry that
 * shows the tabs is the empty href.
 */
export interface RestoreSnapshot {
  version: 1;
  focused: string;
  outlets: Record<string, string[]>;
}

/** The href that stands for the root stack's entry that shows the tabs. */
export const TABS_HOST = "";

let store: NavigationStateStore | undefined;

/** Installs the native snapshot store; flyck/entry does this before the app's router is created. */
export function setNavigationStateStore(next: NavigationStateStore | undefined) {
  store = next;
}

export const navigationStateStore = () => store;

/** Whether a route chain may be restored: none of its routes sets `restore: false`. */
export const restorable = (routes: readonly AnyRoute[]) =>
  !routes.some((route) => (route.options as { restore?: boolean } | undefined)?.restore === false);

/** The screen an entry shows: a pending replace still shows the entry it replaces. */
const shown = (entry: OutletEntry) => (entry.status === "committed" ? entry : entry.replacing);

/**
 * The outlet tree as hrefs. Pending screens are left out, and each outlet stops before its first
 * screen that `canRestore` rejects. An outlet whose first screen it rejects is saved empty, so
 * it starts where the app starts it.
 */
export function takeSnapshot(
  tree: OutletTreeSnapshot,
  canRestore: (outlet: string, href: string) => boolean,
): RestoreSnapshot {
  const outlets: Record<string, string[]> = {};
  for (const [outlet, stack] of Object.entries(tree.outlets)) {
    const hrefs: string[] = [];
    for (const entry of stack) {
      const screen = shown(entry);
      if (screen === undefined) continue;
      if (screen.host === true) {
        hrefs.push(TABS_HOST);
        continue;
      }
      if (!canRestore(outlet, screen.href)) break;
      hrefs.push(screen.href);
    }
    outlets[outlet] = hrefs;
  }
  return { version: 1, focused: tree.focused, outlets };
}

const isHref = (value: unknown) =>
  value === TABS_HOST || (typeof value === "string" && /^\/(?![\\/])/.test(value) && !/[\t\r\n]/.test(value));

/** The saved snapshot, unless it is unreadable or older than `maxAgeMs`. */
export function readSnapshot(
  saved: SavedNavigationState,
  options: { maxAgeMs?: number | undefined; now: number },
): RestoreSnapshot | undefined {
  if (options.maxAgeMs !== undefined && options.now - saved.savedAt > options.maxAgeMs) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(saved.snapshot);
  } catch {
    return undefined;
  }
  const value = parsed as Partial<RestoreSnapshot> | null;
  if (value?.version !== 1 || typeof value.focused !== "string") return undefined;
  if (typeof value.outlets !== "object" || value.outlets === null || Array.isArray(value.outlets)) return undefined;
  for (const hrefs of Object.values(value.outlets)) {
    if (!Array.isArray(hrefs) || !hrefs.every(isHref)) return undefined;
  }
  return value as RestoreSnapshot;
}

/**
 * Hands the store a new snapshot on every change of the committed outlet tree. Returns a
 * function that stops it.
 */
export function recordSnapshots(options: {
  subscribe: (listener: () => void) => () => void;
  take: () => RestoreSnapshot;
  save: (snapshot: string) => void;
}) {
  let last: string | undefined;
  const record = () => {
    const next = JSON.stringify(options.take());
    if (next === last) return;
    options.save(next);
    last = next;
  };
  record();
  return options.subscribe(record);
}
