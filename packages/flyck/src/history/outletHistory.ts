import {
  createHistory,
  parseHref,
  type NavigationBlocker,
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
  /** For a pending replace, the committed entry whose screen stays until this one commits. */
  replacing?: OutletEntry | undefined;
  /** A root stack entry presented as a modal or sheet. */
  modal?: boolean;
  /** The root stack entry that shows the tab outlets; the location is then the focused tab's. */
  host?: boolean;
}

export interface OutletDefinition {
  id: string;
  /** The href of the outlet's first screen. */
  root: string;
}

export interface OutletTreeOptions {
  /**
   * The root stack. It presents modals, and one of its screens shows the tabs. Without it the
   * tabs are the primary navigator.
   */
  root?: OutletDefinition;
  /** Tab outlets of the primary navigator, the first is focused initially. */
  tabs: OutletDefinition[];
  /** Named slots, each with its own stack that is always visible. */
  slots?: OutletDefinition[];
  /**
   * Maps a primary-router href to its outlet and the hrefs that must sit beneath it. A modal
   * goes on the root stack; any other target dismisses the modals first.
   */
  resolve(href: string): { outlet: string; ancestors: string[]; modal?: boolean; tab?: string | undefined };
  /**
   * A redirect resets every stack and tab to end at its target, so back cannot reach the
   * screens before it. It needs the #932 fix in nitro-ui-navigation; without it a redirect
   * replaces only the current screen.
   */
  resetOnRedirect?: boolean;
  // followups — begin
  /**
   * A cold deep link puts the target's parent screens beneath it once it commits (R39). It
   * needs the same upstream fixes; without it only the target screen opens (KTD10).
   */
  buildDeepLinkStack?: boolean;
  // followups — end
}

export interface OutletTreeSnapshot {
  focused: string;
  outlets: Readonly<Record<string, readonly OutletEntry[]>>;
}

export type OutletView = { slot: string } | undefined;

export interface OutletTree {
  /** The ids of the slot outlets. */
  readonly slots: readonly string[];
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
  /**
   * Shows a pending entry before it loads, with the matches the router presents while its data
   * is pending. Its `commit` later swaps in the loaded matches.
   */
  present(historyKey: string, matches: readonly unknown[]): void;
  /**
   * Drops the committed matches of entries `forget` selects, except `keep`'s. Their screens show
   * a pending state until the router loads them again when they regain focus.
   */
  forget(forget: (matches: readonly unknown[]) => boolean, keep: string): void;
  /** Adds a slot's outlet, starting at `root`. */
  addSlot(id: string, root: string): void;
  /**
   * Starts the primary navigator over at a launch URL, before anything has loaded. A modal is
   * presented over the screens it needs beneath it. Returns the target entry's history key.
   */
  launch(href: string, state: HistoryState): string;
  /**
   * Puts the screens a launch target needs beneath it, once its navigation committed without a
   * redirect or not-found. Does nothing for any other entry, or after the first call.
   */
  hydrate(historyKey: string): void;
  /**
   * Where a redirect inside a slot goes: the app's main router, since a slot's routes do not
   * include the redirect's target.
   */
  onSlotRedirect?: ((href: string, state: HistoryState) => void) | undefined;
}

/** History state a redirect's navigation carries, so the outlet history can tell it apart. */
export const REDIRECT_STATE = "__nitroRedirect";
export const PRESENTATION_STATE = "__nitroPresentation";
/** History state of a navigation that came in as a URL, which builds the target's full stack. */
export const DEEP_LINK_STATE = "__nitroDeepLink";

/** Whether history state carries the tag `key`. */
export const hasState = (state: unknown, key: string): boolean => (state as Record<string, unknown>)[key] === true;
/** Whether history state belongs to a redirect's navigation. */
export const isRedirectState = (state: unknown): boolean => hasState(state, REDIRECT_STATE);

let nextNativeKey = 0;
const createNativeKey = () => `n${++nextNativeKey}`;
const createHistoryKey = () => Math.random().toString(36).slice(2, 10);
export const pathOf = (href: string) => href.split(/[?#]/)[0];

function createEntry(href: string, state: HistoryState, status: OutletEntry["status"]): OutletEntry {
  const parsed = { __TSR_index: 0, ...state } as ParsedHistoryState;
  parsed.__TSR_key ??= createHistoryKey();
  parsed.key ??= parsed.__TSR_key;
  return { nativeKey: createNativeKey(), href, state: parsed, status };
}

const createHost = (): OutletEntry => ({ ...createEntry("", {}, "committed"), host: true });

export function createOutletTree(options: OutletTreeOptions): OutletTree {
  const tabIds = new Set(options.tabs.map((tab) => tab.id));
  const rootId = options.root?.id;
  const outlets: Record<string, OutletEntry[]> = {};
  for (const outlet of options.slots ?? []) outlets[outlet.id] = [createEntry(outlet.root, {}, "committed")];
  let focused = options.tabs[0]?.id ?? rootId!;
  /** The launch target's history key and the screens that go beneath it once it commits. */
  let hydration: { key: string; outlet: string; ancestors: string[] } | undefined;

  /** Starts every primary outlet over, ending at `href`; returns the target entry. */
  function seed(href: string, state: HistoryState) {
    for (const tab of options.tabs) outlets[tab.id] = [createEntry(tab.root, {}, "committed")];
    focused = options.tabs[0]?.id ?? rootId!;
    const resolved = options.resolve(href);
    const target = createEntry(href, state, "committed");
    const beneath = () => resolved.ancestors.map((ancestor) => createEntry(ancestor, {}, "committed"));
    if (resolved.modal === true) target.modal = true;
    if (rootId === undefined) {
      focused = resolved.outlet;
      const tab = outlets[resolved.outlet]!;
      if (tab[0]!.href === href) tab[0] = { ...target, modal: undefined };
      else tab.push(...(resolved.modal === true ? beneath() : []), target);
      return target;
    }
    if (resolved.modal === true) {
      if (resolved.tab !== undefined) {
        focused = resolved.tab;
        outlets[resolved.tab]!.push(...beneath());
        outlets[rootId] = [createHost(), target];
      } else if (resolved.ancestors.length > 0) {
        outlets[rootId] = [...beneath(), target];
      } else {
        outlets[rootId] = [{ ...target, modal: undefined }];
      }
      return target;
    }
    if (tabIds.has(resolved.outlet)) {
      outlets[rootId] = [createHost()];
      focused = resolved.outlet;
      const tab = outlets[resolved.outlet]!;
      if (tab[0]!.href === href) tab[0] = target;
      else tab.push(target);
    } else {
      outlets[rootId] = [target];
    }
    return target;
  }
  if (options.root !== undefined) seed(options.root.root, {});
  else for (const tab of options.tabs) outlets[tab.id] = [createEntry(tab.root, {}, "committed")];
  let snapshot: OutletTreeSnapshot | undefined;
  const listeners = new Set<() => void>();
  const histories = new Map<string, RouterHistory>();

  const hostShown = () => rootId === undefined || outlets[rootId]!.at(-1)!.host === true;
  /** The outlet whose top entry is the primary location. */
  const primary = () => (hostShown() ? focused : rootId!);
  const changed = () => {
    // Without the tabs screen on the root stack the tabs are gone natively, so they start over.
    if (rootId !== undefined && !outlets[rootId]!.some((entry) => entry.host)) {
      for (const id of tabIds) outlets[id]!.splice(1);
    }
    snapshot = undefined;
    for (const listener of listeners) {
      // One failing listener must not keep the rest from hearing about the change.
      try {
        listener();
      } catch (error) {
        console.error("flyck: an outlet tree listener failed.", error);
      }
    }
  };
  const outletOf = (view: OutletView) => view?.slot ?? primary();
  const stackOf = (id: string) => {
    const stack = outlets[id];
    if (stack === undefined) throw new Error(`Unknown outlet "${id}".`);
    return stack;
  };
  const dropPending = (stack: OutletEntry[]) => {
    // A pending push was never shown, so it goes; a pending replace gives back the screen it replaces.
    while (stack.length > 1 && stack.at(-1)!.status === "pending") {
      const { replacing } = stack.at(-1)!;
      if (replacing === undefined) stack.pop();
      else stack[stack.length - 1] = replacing;
    }
  };
  const trim = (stack: OutletEntry[], count: number) => stack.splice(Math.max(1, stack.length - count));
  const notify = (view: string, type: "BACK" | "GO") => {
    const history = histories.get(view);
    history?.notify(type === "GO" ? { type, index: 0 } : { type });
  };
  const viewOf = (outlet: string) => (tabIds.has(outlet) || outlet === rootId ? "main" : outlet);
  /** Whether an outlet's top entry is the primary location. */
  const onPrimaryPath = (outlet: string) => outlet === rootId || (outlet === focused && hostShown());

  /** Makes the target outlet end exactly at `href`: pops to it, or pushes it with its ancestors. */
  function pushPrimary(href: string, state: HistoryState, presentModal = false) {
    const resolved = options.resolve(href);
    const { ancestors } = resolved;
    // A redirect presented as a modal goes on the root stack over everything.
    const modal = presentModal || resolved.modal === true;
    const outlet = presentModal && rootId !== undefined ? rootId : resolved.outlet;
    let crossOutlet = outlet !== focused;
    if (rootId !== undefined) {
      const rootStack = stackOf(rootId);
      dropPending(rootStack);
      if (!modal) {
        while (rootStack.length > 1 && rootStack.at(-1)!.modal) rootStack.pop();
      }
      if (tabIds.has(outlet)) {
        const host = rootStack.findIndex((entry) => entry.host);
        if (host === -1) rootStack.push(createHost());
        else rootStack.splice(host + 1);
      } else {
        crossOutlet = false;
      }
    }
    if (!modal && options.resetOnRedirect === true && hasState(state, DEEP_LINK_STATE)) {
      crossOutlet = true;
    }
    if (outlet !== rootId) focused = outlet;
    const stack = stackOf(outlet);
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
    const entry = createEntry(href, state, "pending");
    if (modal) entry.modal = true;
    stack.push(entry);
  }

  /**
   * A replace into another outlet takes the screen it replaces off its stack, so back cannot
   * return to it: a root stack screen, the tabs screen when the target is on the root stack, or
   * the top of a tab when the target is in another tab. A tab's root stays.
   */
  function leaveReplaced(target: string) {
    if (rootId !== undefined && !hostShown()) {
      outlets[rootId]!.pop();
      return;
    }
    if (rootId !== undefined && !tabIds.has(target)) {
      const rootStack = outlets[rootId]!;
      rootStack.splice(rootStack.findIndex((entry) => entry.host));
      return;
    }
    const tab = outlets[focused]!;
    if (tab.length > 1) tab.pop();
  }

  /** Makes every stack and tab start over, with the primary navigator ending at `href`. */
  function resetTo(href: string, state: HistoryState) {
    const { outlet } = options.resolve(href);
    for (const id of tabIds) {
      dropPending(outlets[id]!);
      outlets[id]!.splice(1);
    }
    const replacement = (current: OutletEntry) => {
      const entry = createEntry(href, state, "pending");
      // The screen on top stays until the target commits, so no stack is ever empty.
      entry.replacing = current.status === "committed" ? current : current.replacing;
      return entry;
    };
    if (tabIds.has(outlet)) {
      if (rootId !== undefined) outlets[rootId] = [outlets[rootId]!.find((entry) => entry.host) ?? createHost()];
      focused = outlet;
      const tab = outlets[outlet]!;
      if (tab[0]!.href === href) tab[0] = { ...tab[0]!, state: { ...tab[0]!.state, ...state } as ParsedHistoryState };
      else tab.push(createEntry(href, state, "pending"));
      return;
    }
    const stack = stackOf(outlet);
    dropPending(stack);
    stack.splice(0, stack.length, replacement(stack.at(-1)!));
  }

  function createView(view: OutletView): RouterHistory {
    const pop = (count: number) => {
      // Back at a tab's root leaves the tabs screen on the root stack.
      for (let left = count; left > 0; left--) {
        const stack = stackOf(outletOf(view));
        if (stack.length > 1) stack.pop();
        else if (view === undefined && rootId !== undefined && outlets[rootId]!.length > 1) outlets[rootId]!.pop();
        else break;
      }
      changed();
    };
    let blockers: NavigationBlocker[] = [];
    const history = createHistory({
      getBlockers: () => blockers,
      setBlockers: (next) => (blockers = next),
      getLocation: () => {
        const stack = stackOf(outletOf(view));
        const entry = stack.at(-1)!;
        return parseHref(entry.href, { ...entry.state, __TSR_index: stack.length - 1 });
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
        const tags = state as Record<string, unknown>;
        if (view !== undefined && tags[REDIRECT_STATE] === true && tree.onSlotRedirect !== undefined) {
          dropPending(stackOf(view.slot));
          changed();
          tree.onSlotRedirect(href, state);
          return;
        }
        if (view === undefined && tags[PRESENTATION_STATE] === "modal") {
          dropPending(stackOf(primary()));
          pushPrimary(href, state, true);
          changed();
          return;
        }
        if (view === undefined && tags[REDIRECT_STATE] === true && options.resetOnRedirect === true) {
          resetTo(href, state);
          changed();
          return;
        }
        if (view === undefined && options.resolve(href).outlet !== primary()) {
          dropPending(stackOf(primary()));
          const target = options.resolve(href);
          // A modal presents over the screens beneath it, so they stay.
          if (target.modal !== true) leaveReplaced(target.outlet);
          pushPrimary(href, state);
          changed();
          return;
        }
        const stack = stackOf(outletOf(view));
        const current = stack[stack.length - 1]!;
        const replacement = createEntry(href, state, "pending");
        if (pathOf(current.href) === pathOf(href)) {
          replacement.nativeKey = current.nativeKey;
          replacement.status = current.status;
          replacement.matches = current.matches;
        } else if (current.status === "committed") {
          replacement.replacing = current;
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
    const canGoBack = () =>
      stackOf(outletOf(view)).length > 1 || (view === undefined && rootId !== undefined && outlets[rootId]!.length > 1);
    const { back, go, push, replace } = history;
    /**
     * Runs the navigation unless a blocker blocks it. TanStack's history checks blockers only for
     * push and replace in a browser, so the outlet history checks every navigation itself.
     */
    const guarded = (
      type: "PUSH" | "REPLACE" | "BACK" | "GO",
      next: () => { href: string; state: HistoryState },
      navigateOptions: { ignoreBlocker?: boolean } | undefined,
      run: () => void,
    ) => {
      const active = navigateOptions?.ignoreBlocker === true ? [] : [...blockers];
      if (active.length === 0) return run();
      const target = next();
      void (async () => {
        for (const blocker of active) {
          const blocked = await blocker.blockerFn({
            currentLocation: history.location,
            nextLocation: parseHref(target.href, target.state as ParsedHistoryState),
            action: type,
          });
          if (blocked) return;
        }
        run();
      })();
    };
    /** The entry `count` screens below the top, which a back of that many shows. */
    const below = (count: number) => {
      const stack = stackOf(outletOf(view));
      const entry = stack[Math.max(0, stack.length - 1 - count)]!;
      return { href: entry.href, state: entry.state };
    };
    history.canGoBack = canGoBack;
    history.back = (navigateOptions) => {
      if (canGoBack())
        guarded(
          "BACK",
          () => below(1),
          navigateOptions,
          () => back({ ...navigateOptions, ignoreBlocker: true }),
        );
    };
    history.go = (delta, navigateOptions) => {
      if (delta < 0 && !canGoBack()) return;
      guarded(
        "GO",
        () => below(-delta),
        navigateOptions,
        () => go(delta, { ...navigateOptions, ignoreBlocker: true }),
      );
    };
    history.push = (href, state, navigateOptions) =>
      guarded(
        "PUSH",
        () => ({ href, state: state ?? {} }),
        navigateOptions,
        () => push(href, state, navigateOptions),
      );
    history.replace = (href, state, navigateOptions) =>
      guarded(
        "REPLACE",
        () => ({ href, state: state ?? {} }),
        navigateOptions,
        () => replace(href, state, navigateOptions),
      );
    return history;
  }

  const slotIds = (options.slots ?? []).map((slot) => slot.id);
  const tree: OutletTree = {
    slots: slotIds,
    launch(href, state) {
      // Nothing has rendered yet, so the target shows nothing until its first load commits.
      const target = seed(href, state);
      const { outlet, ancestors, modal } = options.resolve(href);
      // A modal already has its screens beneath it; any other target gets them only if it commits.
      hydration =
        modal === true || ancestors.length === 0 || options.buildDeepLinkStack !== true // followups
          ? undefined
          : { key: target.state.__TSR_key!, outlet, ancestors };
      changed();
      histories.get("main")?.notify({ type: "REPLACE" });
      return target.state.__TSR_key!;
    },
    hydrate(historyKey) {
      const pending = hydration;
      hydration = undefined;
      if (pending === undefined || pending.key !== historyKey) return;
      const stack = stackOf(pending.outlet);
      const index = stack.findIndex((entry) => entry.state.__TSR_key === historyKey);
      if (index === -1) return;
      const present = new Set(stack.slice(0, index).map((entry) => entry.href));
      const missing = pending.ancestors.filter((ancestor) => !present.has(ancestor));
      stack.splice(index, 0, ...missing.map((ancestor) => createEntry(ancestor, {}, "committed")));
      changed();
    },
    addSlot(id, root) {
      if (outlets[id] !== undefined) throw new Error(`An outlet named "${id}" already exists.`);
      outlets[id] = [createEntry(root, {}, "committed")];
      slotIds.push(id);
      changed();
    },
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
      trim(stack, count);
      changed();
      if (viewOf(outlet) !== "main" || onPrimaryPath(outlet)) notify(viewOf(outlet), "BACK");
    },
    tabSelected(tab) {
      if (!tabIds.has(tab)) throw new Error(`Unknown tab "${tab}".`);
      if (tab === focused) return;
      dropPending(stackOf(focused));
      focused = tab;
      changed();
      if (hostShown()) notify("main", "GO");
    },
    forget(forget, keep) {
      let forgot = false;
      for (const stack of Object.values(outlets)) {
        stack.forEach((entry, index) => {
          if (entry.host || entry.state.__TSR_key === keep || entry.matches === undefined) return;
          if (!forget(entry.matches)) return;
          stack[index] = { ...entry, matches: undefined };
          forgot = true;
        });
      }
      if (forgot) changed();
    },
    present(historyKey, matches) {
      for (const stack of Object.values(outlets)) {
        const index = stack.findIndex((candidate) => candidate.state.__TSR_key === historyKey);
        if (index === -1) continue;
        if (stack[index]!.status === "pending") tree.commit(historyKey, matches);
        return;
      }
    },
    commit(historyKey, matches) {
      for (const stack of Object.values(outlets)) {
        const index = stack.findIndex((candidate) => candidate.state.__TSR_key === historyKey);
        if (index === -1) continue;
        const entry = stack[index]!;
        // Committing what is already committed changes nothing, so screens aren't told.
        if (entry.status === "committed" && entry.matches === matches && entry.replacing === undefined) return;
        stack[index] = { ...entry, status: "committed", matches, replacing: undefined };
        changed();
        return;
      }
    },
  };
  return tree;
}
