import type { OutletEntry, OutletTree } from "../history/outletHistory";

/** The route param that carries an entry's native key. React Navigation's PUSH makes its own route keys. */
export const NATIVE_KEY_PARAM = "__flyckKey";
/** The one route name every native stack uses; screens render from their entry, not the route name. */
export const SCREEN_ROUTE = "Screen";

type ScreenParams = { [NATIVE_KEY_PARAM]: string };
type ScreenRoute = { name: typeof SCREEN_ROUTE; params: ScreenParams };

export type NativeAction =
  | { type: "PUSH"; payload: ScreenRoute; target: string }
  | { type: "POP"; payload: { count: number }; target: string }
  | { type: "RESET"; payload: { index: number; routes: ScreenRoute[] }; target: string }
  | { type: "JUMP_TO"; payload: { name: string }; target: string };

/** The subset of a React Navigation state the reconciler reads. */
export interface NativeState {
  type?: string;
  key: string;
  index: number;
  routes: { name: string; key: string; params?: object | undefined; state?: NativeState | undefined }[];
}

/**
 * What a navigation container shows: a tab navigator whose tabs hold stacks, or a stack. A
 * stack with `tabs` has one screen, the outlet tree's host entry, that shows those tabs.
 */
export type NativeLayout = ({ kind: "tabs"; tabs: string[] } | { kind: "stack"; outlet: string; tabs?: string[] }) & {
  /** The enclosing tab of each nested tab, independent of URL path or route naming. */
  parentsByTab?: Record<string, string>;
};

export function tabPath(layout: NativeLayout, focused: string) {
  const path = [focused];
  for (let parent = layout.parentsByTab?.[focused]; parent; parent = layout.parentsByTab?.[parent])
    path.unshift(parent);
  return path;
}

interface Snapshot {
  focused?: string | undefined;
  /** Native keys per mounted stack outlet. A tab's stack is absent until its first visit. */
  stacks: Record<string, string[]>;
}

export interface ReconcilerOptions {
  tree: OutletTree;
  layout: NativeLayout;
  dispatch: (action: NativeAction) => void;
  /** Runs a reconcile pass outside the current callback. Defaults to `queueMicrotask`. */
  schedule?: (task: () => void) => void;
  /**
   * Runs a task once the container has reported nothing for a while, and returns a function
   * that cancels it. Defaults to a 300 ms timer.
   */
  whenQuiet?: (task: () => void) => () => void;
}

const QUIET_MS = 300;
const afterQuietPeriod = (task: () => void) => {
  const timer = setTimeout(task, QUIET_MS);
  return () => clearTimeout(timer);
};

export interface Reconciler {
  ready(state: NativeState): void;
  onStateChange(state: NativeState | undefined): void;
  dispose(): void;
}

const sameKeys = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((key, index) => key === right[index]);

const isPrefix = (prefix: readonly string[], keys: readonly string[]) =>
  prefix.length < keys.length && prefix.every((key, index) => key === keys[index]);

/** The native key a screen's route params carry. */
export const nativeKeyOf = (params: object | undefined) =>
  (params as Partial<ScreenParams> | undefined)?.[NATIVE_KEY_PARAM];

/**
 * The native keys an outlet's entries should show: committed entries, and for a pending
 * replace the screen it replaces until it commits.
 */
export const visibleNativeKeys = (entries: readonly OutletEntry[]) =>
  entries.flatMap((entry) => {
    if (entry.status === "committed") return [entry.nativeKey];
    return entry.replacing === undefined ? [] : [entry.replacing.nativeKey];
  });

function routeKeys(stack: NativeState) {
  return stack.routes.map((route) => nativeKeyOf(route.params) ?? "");
}

/** Follow the selected branch and remember the navigator that actually owns each mounted tab. */
export function readTabs(
  state: NativeState,
  stacks: Record<string, string[]>,
  stackKeys?: Map<string, string>,
  navigators?: Map<string, string>,
): string | undefined {
  for (const route of state.routes) {
    navigators?.set(route.name, state.key);
    if (!route.state) continue;
    stackKeys?.set(route.name, route.state.key);
    stacks[route.name] = routeKeys(route.state);
  }
  const selected = state.routes[state.index];
  const stack = selected?.state;
  const nested = stack?.routes[stack.index]?.state;
  return nested?.type === "tab" ? readTabs(nested, stacks, stackKeys, navigators) : selected?.name;
}

const screen = (nativeKey: string): ScreenRoute => ({
  name: SCREEN_ROUTE,
  params: { [NATIVE_KEY_PARAM]: nativeKey },
});

/**
 * Drives native navigators from the outlet tree, and writes native changes back to it.
 *
 * Every dispatch appends the native state it will produce to an ordered list. React
 * Navigation may report several of them at once or skip some, so a reported state consumes
 * every expected state up to the one it matches. A state that matches none is a change the
 * user made natively, measured against the last state native was known to be in.
 */
export function createReconciler(options: ReconcilerOptions): Reconciler {
  const { tree, layout, dispatch } = options;
  const schedule = options.schedule ?? queueMicrotask;
  const whenQuiet = options.whenQuiet ?? afterQuietPeriod;
  let cancelQuietCheck: (() => void) | undefined;
  const tabIds = layout.tabs ?? [];
  const outletIds = layout.kind === "tabs" ? layout.tabs : [layout.outlet, ...tabIds];
  let actual: Snapshot | undefined;
  let expected: Snapshot[] = [];
  const stackKeys = new Map<string, string>();
  const navigators = new Map<string, string>();
  let isScheduled = false;
  let disposed = false;

  function read(state: NativeState): Snapshot {
    navigators.clear();
    stackKeys.clear();
    if (layout.kind === "tabs") {
      const stacks: Record<string, string[]> = {};
      return { focused: readTabs(state, stacks, stackKeys, navigators), stacks };
    }
    stackKeys.set(layout.outlet, state.key);
    const stacks = { [layout.outlet]: routeKeys(state) };
    // The tab navigator reports in once the screen hosting it has mounted.
    const host = layout.tabs === undefined ? undefined : state.routes.find((route) => route.state !== undefined);
    return { focused: host === undefined ? undefined : readTabs(host.state!, stacks, stackKeys, navigators), stacks };
  }

  const hostKey = () =>
    layout.kind === "stack"
      ? tree.snapshot().outlets[layout.outlet]?.find((entry) => entry.host)?.nativeKey
      : undefined;

  /** The state after an outlet's stack changes; without the host screen the tabs are gone. */
  function withStack(base: Snapshot, id: string, keys: string[]): Snapshot {
    if (layout.kind === "stack" && layout.tabs !== undefined && id === layout.outlet) {
      const host = hostKey();
      if (host === undefined || !keys.includes(host)) return { stacks: { [id]: keys } };
    }
    return { ...base, stacks: { ...base.stacks, [id]: keys } };
  }

  function desired(): Snapshot {
    const snapshot = tree.snapshot();
    const stacks: Record<string, string[]> = {};
    for (const id of outletIds) {
      stacks[id] = visibleNativeKeys(snapshot.outlets[id] ?? []);
    }
    return { focused: layout.kind === "tabs" || tabIds.length > 0 ? snapshot.focused : undefined, stacks };
  }

  /** Whether a reported state is the expected one. A stack that mounts shows its initial route. */
  function matches(expectedState: Snapshot, reported: Snapshot) {
    // A tab navigator that mounts shows the tab the tree focuses, so an unknown focus matches any.
    if (expectedState.focused !== undefined && expectedState.focused !== reported.focused) return false;
    return outletIds.every((id) => {
      const want = expectedState.stacks[id];
      const got = reported.stacks[id];
      if (want !== undefined) return got !== undefined && sameKeys(want, got);
      if (got === undefined) return true;
      const root = tree.snapshot().outlets[id]?.[0]?.nativeKey;
      return got.length === 1 && got[0] === root;
    });
  }

  /**
   * Writes a user's native change back to the tree. A pop is measured against the screens the
   * tree shows, not the last reported state: a router push that native had not shown yet sits
   * above the popped screen, so it goes with it rather than bringing the popped screen back.
   */
  function writeBack(from: Snapshot, to: Snapshot) {
    const want = desired();
    for (const id of outletIds) {
      const before = from.stacks[id];
      const after = to.stacks[id];
      const shown = want.stacks[id];
      if (before === undefined || after === undefined || shown === undefined) continue;
      // Only a removal from what native showed is the user's; anything else the next pass corrects.
      if (isPrefix(after, before) && isPrefix(after, shown)) tree.nativePopped(id, shown.length - after.length);
    }
    if (to.focused !== undefined && from.focused !== undefined && to.focused !== from.focused) {
      tree.tabSelected(to.focused);
    }
  }

  function reconcile() {
    isScheduled = false;
    if (disposed || actual === undefined) return;
    const want = desired();
    let base = expected.at(-1) ?? actual;
    const send = (action: NativeAction, next: Snapshot) => {
      expected.push(next);
      base = next;
      dispatch(action);
    };
    const jump = () => {
      // Without a reported focus the tab navigator is not mounted yet.
      if (want.focused === undefined || base.focused === undefined || want.focused === base.focused) return;
      // A sibling layout can still be unmounting. Never send it another layout's route.
      const current = tabPath(layout, base.focused);
      const name = tabPath(layout, want.focused).find((tab) => !current.includes(tab));
      const target = name && navigators.get(name);
      if (!name || !target) return;
      send({ type: "JUMP_TO", payload: { name }, target }, { ...base, focused: name });
    };
    // A root stack goes first, so a tabs screen it pushes can mount before its tabs change.
    if (layout.kind === "tabs") jump();
    for (const id of outletIds) {
      if (layout.kind === "stack" && id === tabIds[0]) jump();
      const target = want.stacks[id]!;
      const current = base.stacks[id];
      const stackKey = stackKeys.get(id);
      // A tab's stack mounts on its first visit; its changes wait until it reports in.
      if (current === undefined || stackKey === undefined || sameKeys(current, target)) continue;
      let common = 0;
      while (common < current.length && current[common] === target[common]) common++;
      if (common === 0) {
        send(
          { type: "RESET", payload: { index: target.length - 1, routes: target.map(screen) }, target: stackKey },
          withStack(base, id, target),
        );
        continue;
      }
      if (common < current.length) {
        send(
          { type: "POP", payload: { count: current.length - common }, target: stackKey },
          withStack(base, id, current.slice(0, common)),
        );
      }
      for (let index = common; index < target.length; index++) {
        send(
          { type: "PUSH", payload: screen(target[index]!), target: stackKey },
          withStack(base, id, target.slice(0, index + 1)),
        );
      }
    }
    expectQuiet();
  }

  function requestReconcile() {
    if (isScheduled) return;
    isScheduled = true;
    schedule(reconcile);
  }

  /**
   * An expected state can be skipped for good: UIKit may drop a screen the reconciler pushed,
   * and that state can even match an earlier expectation. Once the container is quiet, any
   * expectation still waiting will not arrive, so reconcile from what native reported.
   */
  function expectQuiet() {
    cancelQuietCheck?.();
    cancelQuietCheck = undefined;
    if (expected.length === 0) return;
    cancelQuietCheck = whenQuiet(() => {
      cancelQuietCheck = undefined;
      if (disposed || expected.length === 0) return;
      expected = [];
      requestReconcile();
    });
  }

  const unsubscribe = tree.subscribe(requestReconcile);

  return {
    ready(state) {
      actual = read(state);
      expected = [];
      requestReconcile();
    },
    onStateChange(state) {
      if (state === undefined || actual === undefined) return;
      const reported = read(state);
      const acknowledged = expected.findIndex((candidate) => matches(candidate, reported));
      if (acknowledged !== -1) {
        expected.splice(0, acknowledged + 1);
        actual = reported;
        expectQuiet();
        requestReconcile();
        return;
      }
      if (matches(actual, reported)) {
        actual = reported;
        // A stack that mounted may now take the changes that waited for it.
        requestReconcile();
        return;
      }
      const before = actual;
      actual = reported;
      expected = [];
      writeBack(before, reported);
      requestReconcile();
    },
    dispose() {
      disposed = true;
      cancelQuietCheck?.();
      unsubscribe();
    },
  };
}
