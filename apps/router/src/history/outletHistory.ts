import {
  createHistory,
  parseHref,
  type HistoryState,
  type ParsedHistoryState,
  type RouterHistory,
} from "@tanstack/history";

/**
 * One screen in an outlet's stack. `nativeKey` identifies the native screen and survives a
 * same-route replace, while `state.__TSR_key` changes with every router navigation.
 */
export interface OutletEntry {
  nativeKey: string;
  href: string;
  state: ParsedHistoryState;
  /** A pending entry has not loaded yet, so no native screen shows it. */
  status: "pending" | "committed";
  /** The router matches this entry committed with, which its screen renders from. */
  matches?: readonly unknown[] | undefined;
  /** For a pending replace, the native key of the screen that stays until this entry commits. */
  replacing?: string | undefined;
}

export interface OutletDefinition {
  id: string;
  /** The href of the outlet's first screen. */
  root: string;
}

export interface OutletTreeOptions {
  /** Tab outlets of the primary navigator, the first is focused initially. */
  tabs: OutletDefinition[];
  /** Named slots, each with its own stack that is always visible. */
  slots?: OutletDefinition[];
  /** Maps a primary-router href to its tab and the hrefs that must sit beneath it. */
  resolve(href: string): { outlet: string; ancestors: string[] };
}

export interface OutletTreeSnapshot {
  focused: string;
  outlets: Readonly<Record<string, readonly OutletEntry[]>>;
}

export type OutletView = { slot: string } | undefined;

export interface OutletTree {
  /** The router history of the primary navigator, or of one slot. */
  history(view?: OutletView): RouterHistory;
  snapshot: () => OutletTreeSnapshot;
  /** Listens to every change of the tree, including pending entries. */
  subscribe: (listener: () => void) => () => void;
  /** Records that the user removed the top `count` screens of an outlet natively. */
  nativePopped(outlet: string, count: number): void;
  /** Records that the user selected a tab natively. */
  tabSelected(tab: string): void;
  /** Marks the entry a router navigation created as loaded, with the matches it rendered. */
  commit(historyKey: string, matches: readonly unknown[]): void;
}

let nextNativeKey = 0;
const createNativeKey = () => `n${++nextNativeKey}`;
const createHistoryKey = () => Math.random().toString(36).slice(2, 10);
const pathOf = (href: string) => href.split(/[?#]/)[0];

function createEntry(href: string, state: HistoryState, status: OutletEntry["status"]): OutletEntry {
  const parsed = { __TSR_index: 0, ...state } as ParsedHistoryState;
  parsed.__TSR_key ??= createHistoryKey();
  parsed.key ??= parsed.__TSR_key;
  return { nativeKey: createNativeKey(), href, state: parsed, status };
}

export function createOutletTree(options: OutletTreeOptions): OutletTree {
  const tabIds = new Set(options.tabs.map((tab) => tab.id));
  const outlets: Record<string, OutletEntry[]> = {};
  for (const outlet of [...options.tabs, ...(options.slots ?? [])]) {
    outlets[outlet.id] = [createEntry(outlet.root, {}, "committed")];
  }
  let focused = options.tabs[0]!.id;
  let snapshot: OutletTreeSnapshot | undefined;
  const listeners = new Set<() => void>();
  const histories = new Map<string, RouterHistory>();

  const changed = () => {
    snapshot = undefined;
    for (const listener of listeners) listener();
  };
  const outletOf = (view: OutletView) => view?.slot ?? focused;
  const stackOf = (id: string) => {
    const stack = outlets[id];
    if (stack === undefined) throw new Error(`Unknown outlet "${id}".`);
    return stack;
  };
  const dropPending = (stack: OutletEntry[]) => {
    while (stack.length > 1 && stack[stack.length - 1]!.status === "pending") stack.pop();
  };
  const notify = (view: string, type: "BACK" | "GO") => {
    const history = histories.get(view);
    history?.notify(type === "GO" ? { type, index: 0 } : { type });
  };
  const viewOf = (outlet: string) => (tabIds.has(outlet) ? "main" : outlet);

  /** Makes the target outlet end exactly at `href`: pops to it, or pushes it with its ancestors. */
  function pushPrimary(href: string, state: HistoryState) {
    const { outlet, ancestors } = options.resolve(href);
    const stack = stackOf(outlet);
    const crossOutlet = outlet !== focused;
    focused = outlet;
    dropPending(stack);
    const existing = stack.findIndex((entry) => entry.href === href);
    if (existing !== -1) {
      stack.splice(existing + 1);
      const entry = stack[existing]!;
      stack[existing] = { ...entry, state: { ...entry.state, ...state } as ParsedHistoryState };
      return;
    }
    if (crossOutlet) {
      let keep = 0;
      for (const [index, entry] of stack.entries()) {
        if (index === 0 || ancestors.includes(entry.href)) keep = index + 1;
        else break;
      }
      stack.splice(keep);
      const present = new Set(stack.map((entry) => entry.href));
      for (const ancestor of ancestors) {
        if (!present.has(ancestor)) stack.push(createEntry(ancestor, {}, "committed"));
      }
    }
    stack.push(createEntry(href, state, "pending"));
  }

  function createView(view: OutletView): RouterHistory {
    const top = () => {
      const stack = stackOf(outletOf(view));
      return stack[stack.length - 1]!;
    };
    const pop = (count: number) => {
      const stack = stackOf(outletOf(view));
      stack.splice(Math.max(1, stack.length - count));
      changed();
    };
    const history = createHistory({
      getLocation: () => {
        const entry = top();
        const index = stackOf(outletOf(view)).indexOf(entry);
        return parseHref(entry.href, { ...entry.state, __TSR_index: index });
      },
      getLength: () => stackOf(outletOf(view)).length,
      pushState: (href, state) => {
        if (view === undefined) pushPrimary(href, state);
        else {
          const stack = stackOf(view.slot);
          dropPending(stack);
          stack.push(createEntry(href, state, "pending"));
        }
        changed();
      },
      replaceState: (href, state) => {
        const stack = stackOf(outletOf(view));
        const current = stack[stack.length - 1]!;
        const replacement = createEntry(href, state, "pending");
        if (pathOf(current.href) === pathOf(href)) {
          replacement.nativeKey = current.nativeKey;
          replacement.status = current.status;
          replacement.matches = current.matches;
        } else if (current.status === "committed") {
          replacement.replacing = current.nativeKey;
        } else {
          replacement.replacing = current.replacing;
        }
        stack[stack.length - 1] = replacement;
        changed();
      },
      back: () => pop(1),
      forward: () => {},
      go: (delta) => {
        if (delta < 0) pop(-delta);
      },
      createHref: (href) => href,
    });
    const canGoBack = () => stackOf(outletOf(view)).length > 1;
    const { back, go } = history;
    history.canGoBack = canGoBack;
    history.back = (navigateOptions) => {
      if (canGoBack()) back(navigateOptions);
    };
    history.go = (delta, navigateOptions) => {
      if (delta >= 0 || canGoBack()) go(delta, navigateOptions);
    };
    return history;
  }

  return {
    history(view) {
      const id = view?.slot ?? "main";
      let history = histories.get(id);
      if (history === undefined) {
        if (view !== undefined) stackOf(view.slot);
        history = createView(view);
        histories.set(id, history);
      }
      return history;
    },
    snapshot() {
      snapshot ??= {
        focused,
        outlets: Object.fromEntries(Object.entries(outlets).map(([id, stack]) => [id, [...stack]])),
      };
      return snapshot;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    nativePopped(outlet, count) {
      const stack = stackOf(outlet);
      dropPending(stack);
      stack.splice(Math.max(1, stack.length - count));
      changed();
      if (viewOf(outlet) !== "main" || outlet === focused) notify(viewOf(outlet), "BACK");
    },
    tabSelected(tab) {
      if (!tabIds.has(tab)) throw new Error(`Unknown tab "${tab}".`);
      if (tab === focused) return;
      // The router's navigation in the tab being left is cancelled by the user's choice.
      dropPending(stackOf(focused));
      focused = tab;
      changed();
      notify("main", "GO");
    },
    commit(historyKey, matches) {
      for (const stack of Object.values(outlets)) {
        const index = stack.findIndex((candidate) => candidate.state.__TSR_key === historyKey);
        if (index === -1) continue;
        stack[index] = { ...stack[index]!, status: "committed", matches, replacing: undefined };
        changed();
        return;
      }
    },
  };
}
