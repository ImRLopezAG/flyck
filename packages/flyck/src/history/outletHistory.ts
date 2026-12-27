import {
  createHistory,
  parseHref,
  type NavigationBlocker,
  type HistoryState,
  type ParsedHistoryState,
  type RouterHistory,
} from "@tanstack/history";

declare const __DEV__: boolean;

/** Bounds chains in which a blocker starts another guarded navigation. */
const MAX_BLOCKER_NAVIGATION_DEPTH = 8;
/** Bounds additional rounds for blockers registered after a navigation starts being judged. */
const MAX_NEW_BLOCKER_ROUNDS = 8;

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
  /** Whether an href shows the same screen as a tab's root href, such as in other letter case. */
  matchesTabRoot?: (tab: OutletDefinition, href: string) => boolean;
  /** Whether two pathnames match the same route and parameters in other letter case. */
  matchesPath?: (a: string, b: string) => boolean;
  /** Initial destination when tabs form the root navigator. */
  initialTabHref?: string;
  /** Named slots, each with its own stack that is always visible. */
  slots?: OutletDefinition[];
  /**
   * Maps a primary-router href to its outlet and the hrefs that must sit beneath it. A modal
   * goes on the root stack; any other target dismisses the modals first.
   */
  resolve(href: string): {
    outlet: string;
    ancestors: string[];
    modal?: boolean;
    tab?: string | undefined;
    tabRoots?: OutletDefinition[] | undefined;
  };
  /**
   * A redirect resets every stack and tab to end at its target, so back cannot reach the
   * screens before it. It needs the #932 fix in nitro-ui-navigation; without it a redirect
   * replaces only the current screen.
   */
  resetOnRedirect?: boolean;
  // followups — begin
  /**
   * A cold deep link puts the target's parent screens beneath it once it commits (R39). It
   * requires native stack resets. Stock navigation keeps the start screen beneath a root target.
   */
  buildDeepLinkStack?: boolean;
  // followups — end
}

export interface OutletTreeSnapshot {
  focused: string;
  outlets: Readonly<Record<string, readonly OutletEntry[]>>;
}

export type OutletView = { slot: string } | undefined;

/** Options of an outlet history's `go`. */
export interface OutletGoOptions {
  ignoreBlocker?: boolean;
  /**
   * The native key of the screen to leave. The navigation does nothing if another screen is on
   * top once it runs, which can be later than the call.
   */
  leaving?: string;
}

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
   * Settles a launch once its first navigation resolved. When the target `historyKey` committed,
   * the screens it needs go beneath it. A redirect takes away the screen kept beneath the target,
   * so back cannot return past it; a not-found keeps it. Does nothing after the first call.
   */
  hydrate(historyKey: string, outcome?: "committed" | "redirected" | "missing"): void;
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
  const samePath = (a: string, b: string) => a === b || options.matchesPath?.(a, b) === true;
  function sameHref(a: string, b: string) {
    if (a === b) return true;
    const from = pathOf(a)!;
    const to = pathOf(b)!;
    return a.slice(from.length) === b.slice(to.length) && samePath(from, to);
  }
  /** Whether `href` shows the same screen as an outlet's first screen, whose href is `first`. */
  const showsFirst = (id: string, first: string, href: string) =>
    sameHref(first, href) || (tabIds.has(id) && options.matchesTabRoot?.({ id, root: first }, href) === true);
  /**
   * The launch target's history key, the screens that go beneath it once it commits, and the
   * screen kept beneath it so back has somewhere to go, which a redirect takes away again.
   */
  let hydration: { key: string; outlet: string; ancestors: string[]; returnPath?: OutletEntry | undefined } | undefined;

  /**
   * Starts every primary outlet over, ending at `href`; returns the target entry and the screen
   * kept beneath it as its return path. A first screen already showing the same href keeps its
   * native key, so the native stack only pushes the target instead of being reset, which stock
   * Nitro UI shows as a pop and a push.
   */
  function seed(href: string, state: HistoryState): { target: OutletEntry; returnPath?: OutletEntry } {
    const previous = (id: string, rootHref: string) => {
      const first = outlets[id]?.[0];
      return first?.status === "committed" && showsFirst(id, rootHref, first.href) ? first : undefined;
    };
    const resolved = options.resolve(href);
    for (const tab of options.tabs) {
      const root = resolved.tabRoots?.find((item) => item.id === tab.id)?.root ?? tab.root;
      outlets[tab.id] = [previous(tab.id, root) ?? createEntry(root, {}, "committed")];
    }
    focused = options.tabs[0]?.id ?? rootId!;
    const rootFirst = rootId === undefined ? undefined : outlets[rootId]?.[0];
    const target = createEntry(href, state, "committed");
    /** The screens beneath a target, reusing the root stack's first screen where it is one of them. */
    const beneath = () =>
      resolved.ancestors.map((ancestor) =>
        rootFirst !== undefined && rootFirst.host !== true && sameHref(rootFirst.href, ancestor)
          ? rootFirst
          : createEntry(ancestor, {}, "committed"),
      );
    /** Puts the target in place of an equivalent first screen, keeping its native key. */
    const asFirst = (first: OutletEntry) => ({ ...first, href, state: target.state, modal: undefined });
    const seedTab = () => {
      focused = resolved.outlet;
      const tab = outlets[focused]!;
      const first = tab[0]!;
      if (showsFirst(focused, first.href, href)) {
        tab[0] = asFirst(first);
        return { target: tab[0] };
      }
      if (resolved.modal === true) tab.push(...beneath());
      tab.push(target);
      return { target };
    };
    const host = () => (rootFirst?.host === true ? rootFirst : createHost());
    if (resolved.modal === true) target.modal = true;
    if (rootId === undefined) return seedTab();
    if (resolved.modal === true) {
      if (resolved.tab !== undefined) {
        focused = resolved.tab;
        outlets[resolved.tab]!.push(...beneath());
        outlets[rootId] = [host(), target];
      } else if (resolved.ancestors.length > 0) {
        outlets[rootId] = [...beneath(), target];
      } else {
        outlets[rootId] = [{ ...target, modal: undefined }];
      }
      return { target };
    }
    if (tabIds.has(resolved.outlet)) {
      outlets[rootId] = [host()];
      return seedTab();
    }
    if (rootFirst !== undefined && rootFirst.host !== true && sameHref(rootFirst.href, href)) {
      outlets[rootId] = [asFirst(rootFirst)];
      return { target: outlets[rootId][0]! };
    }
    // The screen the app starts on stays beneath a root stack target, so back returns to it.
    if (rootFirst !== undefined) {
      outlets[rootId] = [rootFirst, target];
      return { target, returnPath: rootFirst };
    }
    outlets[rootId] = [target];
    return { target };
  }
  if (options.root !== undefined) seed(options.root.root, {});
  else if (options.initialTabHref !== undefined) seed(options.initialTabHref, {});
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
    for (const { id, root } of resolved.tabRoots ?? []) {
      if (!showsFirst(id, root, outlets[id]![0]!.href)) outlets[id] = [createEntry(root, {}, "committed")];
    }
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
    const existing = stack.findIndex((entry, index) =>
      index === 0 ? showsFirst(outlet, entry.href, href) : sameHref(entry.href, href),
    );
    if (existing !== -1) {
      stack.splice(existing + 1);
      const entry = stack[existing]!;
      stack[existing] = { ...entry, href, state: { ...entry.state, ...state } as ParsedHistoryState };
      return;
    }
    if (crossOutlet) {
      let keep = 0;
      for (const [index, entry] of stack.entries()) {
        if (index === 0 || ancestors.some((ancestor) => sameHref(entry.href, ancestor))) keep = index + 1;
        else break;
      }
      stack.splice(keep);
      for (const ancestor of ancestors) {
        if (!stack.some((entry) => sameHref(entry.href, ancestor))) stack.push(createEntry(ancestor, {}, "committed"));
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
      const first = tab[0]!;
      if (showsFirst(outlet, first.href, href)) {
        tab[0] = { ...first, href, state: { ...first.state, ...state } as ParsedHistoryState };
      } else tab.push(createEntry(href, state, "pending"));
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
        if (
          view === undefined ? samePath(pathOf(current.href)!, pathOf(href)!) : pathOf(current.href) === pathOf(href)
        ) {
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
    let queue: Promise<void> = Promise.resolve();
    let waiting = 0;
    // A queued request inherits depth only from an active blocker phase in this history.
    let judgingDepth: number | undefined;
    /**
     * Runs the navigation unless a blocker blocks it. TanStack's history checks blockers only for
     * push and replace in a browser, so the outlet history checks every navigation itself.
     *
     * Native tab selections and pops do not wait for blockers, so they can change which screen a
     * navigation leaves or a back reveals. Earlier answers then no longer apply, and the blockers
     * registered by that time are asked about the new pair. Someone who switches tabs
     * and comes back is asked about the first pair once more. A pair that comes back a second time
     * drops the navigation: a blocker that switches tabs whenever it is asked
     * would otherwise be asked forever, holding every later navigation. `next` returns undefined
     * when there is nowhere to go, which also drops the navigation.
     */
    const guarded = (
      type: "PUSH" | "REPLACE" | "BACK" | "GO",
      next: () => { href: string; state: HistoryState } | undefined,
      navigateOptions: { ignoreBlocker?: boolean } | undefined,
      run: () => void,
    ) => {
      const checkBlockers = navigateOptions?.ignoreBlocker !== true;
      // Navigations run in the order they were made: one that a blocker holds keeps the ones
      // after it waiting, so a rapid push, back or replace never lands before an earlier one.
      if ((!checkBlockers || blockers.length === 0) && waiting === 0) return run();
      const depth = judgingDepth === undefined ? 0 : judgingDepth + 1;
      if (depth > MAX_BLOCKER_NAVIGATION_DEPTH) {
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.warn("flyck: a blocker keeps navigating. The latest navigation was dropped.");
        }
        return;
      }
      const pops = type === "BACK" || type === "GO";
      // An entry keeps its state object until a navigation changes it. A push or replace has a
      // fixed destination, so only the leaving entry can change.
      const endpoints = () =>
        checkBlockers ? { from: below(0).state, to: pops ? next()?.state : undefined } : undefined;
      waiting++;
      queue = queue.then(async () => {
        try {
          let judged = endpoints();
          const asked: ReturnType<typeof endpoints>[] = [];
          const askedThisRound = new Set<NavigationBlocker>();
          const known = new Set(blockers);
          let newBlockerRounds = 0;
          while (checkBlockers) {
            const current = endpoints();
            if (current?.from !== judged?.from || current?.to !== judged?.to) {
              if (asked.filter((pair) => pair?.from === current?.from && pair?.to === current?.to).length > 1) return;
              judged = current;
              askedThisRound.clear();
            }
            const target = next();
            if (target === undefined) return;
            let blocker = blockers.find((candidate) => known.has(candidate) && !askedThisRound.has(candidate));
            if (blocker === undefined) {
              const fresh = blockers.filter((candidate) => !known.has(candidate));
              if (fresh.length === 0) break;
              if (newBlockerRounds >= MAX_NEW_BLOCKER_ROUNDS) {
                if (typeof __DEV__ !== "undefined" && __DEV__) {
                  console.warn("flyck: blockers keep being registered during navigation. The navigation was dropped.");
                }
                return;
              }
              newBlockerRounds++;
              for (const candidate of fresh) known.add(candidate);
              blocker = fresh[0]!;
            }
            if (askedThisRound.size === 0) asked.push(judged);
            askedThisRound.add(blocker);
            judgingDepth = depth;
            const blocked = await blocker.blockerFn({
              currentLocation: history.location,
              nextLocation: parseHref(target.href, target.state as ParsedHistoryState),
              action: type,
            });
            if (blocked) return;
          }
          // Subscribers notified by the applied navigation can start a fresh navigation.
          judgingDepth = undefined;
          run();
        } catch (error) {
          judgingDepth = undefined;
          console.error("flyck: a navigation blocker failed.", error);
        } finally {
          judgingDepth = undefined;
          waiting--;
        }
      });
    };
    /** The entry `count` screens below the top, which a back of that many shows. */
    const below = (count: number) => {
      const rootStack = view === undefined && rootId !== undefined ? outlets[rootId]! : undefined;
      let rootIndex = rootStack === undefined ? 0 : rootStack.length - 1;
      let stack = stackOf(outletOf(view));
      let index = stack.length - 1;
      // Walks down as `pop` does: back at a tab's root goes on down the root stack, and landing on
      // the tabs screen shows the focused tab's top screen.
      for (let left = count; left > 0; left--) {
        if (index > 0) index--;
        else if (rootStack !== undefined && stack !== rootStack && rootIndex > 0) {
          stack = rootStack;
          // The screen beneath the tabs screen, which a back at a tab's root takes off.
          index = rootIndex - 1;
        } else break;
        if (stack === rootStack) {
          rootIndex = index;
          if (stack[index]!.host === true) {
            stack = outlets[focused]!;
            index = stack.length - 1;
          }
        }
      }
      const entry = stack[index]!;
      return { href: entry.href, state: entry.state };
    };
    history.canGoBack = canGoBack;
    // A back that waited behind another navigation checks again that there is somewhere to go.
    history.back = (navigateOptions) => {
      if (waiting > 0 || canGoBack())
        guarded(
          "BACK",
          () => (canGoBack() ? below(1) : undefined),
          navigateOptions,
          () => {
            if (canGoBack()) back({ ...navigateOptions, ignoreBlocker: true });
          },
        );
    };
    history.go = (delta, navigateOptions?: OutletGoOptions) => {
      const leaving = navigateOptions?.leaving;
      if (delta < 0 && waiting === 0 && !canGoBack()) return;
      guarded(
        "GO",
        () => (delta >= 0 || canGoBack() ? below(-delta) : undefined),
        navigateOptions,
        () => {
          if (leaving !== undefined && stackOf(outletOf(view)).at(-1)!.nativeKey !== leaving) return;
          if (delta >= 0 || canGoBack()) go(delta, { ...navigateOptions, ignoreBlocker: true });
        },
      );
    };
    history.push = (href, state, navigateOptions) =>
      guarded(
        "PUSH",
        () => ({ href, state: state ?? {} }),
        navigateOptions,
        () => push(href, state, { ...navigateOptions, ignoreBlocker: true }),
      );
    history.replace = (href, state, navigateOptions) =>
      guarded(
        "REPLACE",
        () => ({ href, state: state ?? {} }),
        navigateOptions,
        () => replace(href, state, { ...navigateOptions, ignoreBlocker: true }),
      );
    return history;
  }

  const slotIds = (options.slots ?? []).map((slot) => slot.id);
  const tree: OutletTree = {
    slots: slotIds,
    launch(href, state) {
      // Nothing has rendered yet, so the target shows nothing until its first load commits.
      const { target, returnPath } = seed(href, state);
      const { outlet, ancestors, modal } = options.resolve(href);
      // A modal already has its screens beneath it; any other target gets them only if it commits.
      const builds = modal !== true && ancestors.length > 0 && options.buildDeepLinkStack === true; // followups
      hydration =
        !builds && returnPath === undefined
          ? undefined
          : { key: target.state.__TSR_key!, outlet, ancestors: builds ? ancestors : [], returnPath };
      changed();
      histories.get("main")?.notify({ type: "REPLACE" });
      return target.state.__TSR_key!;
    },
    hydrate(historyKey, outcome = "committed") {
      const pending = hydration;
      hydration = undefined;
      if (pending === undefined) return;
      if (outcome === "redirected") {
        // A redirect, such as to sign-in, must not leave the way back to the screen the link replaced.
        const stack = outlets[pending.outlet];
        if (!pending.returnPath) return;
        const index = stack?.indexOf(pending.returnPath) ?? -1;
        if (stack !== undefined && index !== -1 && index < stack.length - 1) {
          stack.splice(index, 1);
          changed();
        }
        return;
      }
      if (outcome !== "committed" || pending.key !== historyKey || pending.ancestors.length === 0) return;
      const stack = stackOf(pending.outlet);
      const index = stack.findIndex((entry) => entry.state.__TSR_key === historyKey);
      if (index === -1) return;
      const present = stack.slice(0, index);
      const missing = pending.ancestors.filter((ancestor) => !present.some((entry) => sameHref(entry.href, ancestor)));
      if (missing.length === 0) return;
      // In route order, after the screens already beneath that come before them.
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
        // Reuse a lone root controller. Replacing it via RESET can leave the old screen visible
        // on stock UIKit. The pending entry keeps the previous content until this commit.
        const nativeKey =
          index === 0 && stack.length === 1 && rootId !== undefined && stack === outlets[rootId]
            ? (entry.replacing?.nativeKey ?? entry.nativeKey)
            : entry.nativeKey;
        stack[index] = { ...entry, nativeKey, status: "committed", matches, replacing: undefined };
        changed();
        return;
      }
    },
  };
  return tree;
}
