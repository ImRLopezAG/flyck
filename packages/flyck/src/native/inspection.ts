import type { OutletTree } from "../history/outletHistory";
import { nativeKeyOf, visibleNativeKeys, type NativeLayout, type NativeState } from "./reconciler";

/** The parts of an outlet entry the panel shows; JSON-safe. */
export interface DevtoolsEntry {
  nativeKey: string;
  href: string;
  status: "pending" | "committed";
}

/** What the app publishes after every commit and native change. */
export interface DevtoolsSnapshot {
  windowId: string;
  /** Feature panels contributed by registered packages. */
  panels?: string[];
  layout: NativeLayout;
  /** The router's focused outlet. */
  focused: string;
  outlets: Record<string, DevtoolsEntry[]>;
  /** Native keys the reconciler drives each outlet's stack towards. */
  expected: Record<string, string[]>;
  /** The container's last reported state, undefined until it reports. */
  actual: NativeState | undefined;
  /** The router's current location and matches, when the client has the router. */
  location?: string;
  matches?: DevtoolsMatch[];
  // auth — begin
  /** The app's session from createAuth: status, user id and expiry, never a token. */
  auth?: import("../extensions/session").AuthSummary;
  // auth — end
  // accessibility — begin
  /** Missing labels and tap targets under the platform minimum (44 pt iOS, 48 dp Android) among the controls mounted now. */
  a11y?: import("../a11y/audit").AccessibilityIssue[];
  // accessibility — end
  // styling — begin
  /** Mounted views styled with Tailwind or StyleX, with the layout and style they resolve to. */
  styles?: {
    id: string;
    component: string;
    className: string;
    layout?: Record<string, unknown>;
    style?: Record<string, unknown>;
    text?: Record<string, unknown>;
  }[];
  // styling — end
}

/** A route match as the Matches panel shows it. */
export interface DevtoolsMatch {
  routeId: string;
  pathname: string;
  status: string;
  params: Record<string, string>;
  /** Whether the match has loader data. */
  loaded: boolean;
}

export type OutletSyncStatus = "in-sync" | "out-of-sync" | "unmounted";

export interface OutletDiff {
  id: string;
  status: OutletSyncStatus;
  router: string[];
  native: string[] | undefined;
}

export interface SnapshotDiff {
  inSync: boolean;
  focus: { router: string; native: string | undefined; inSync: boolean };
  outlets: OutletDiff[];
}

const keysOf = (stack: NativeState) => stack.routes.map((route) => nativeKeyOf(route.params) ?? "");

function readTabs(state: NativeState, stacks: Record<string, string[]>) {
  for (const route of state.routes) if (route.state !== undefined) stacks[route.name] = keysOf(route.state);
  return state.routes[state.index]?.name;
}

function readNative(layout: NativeLayout, state: NativeState | undefined) {
  const stacks: Record<string, string[]> = {};
  if (state === undefined) return { focused: undefined, stacks };
  if (layout.kind === "tabs") return { focused: readTabs(state, stacks), stacks };
  stacks[layout.outlet] = keysOf(state);
  const host = layout.tabs === undefined ? undefined : state.routes.find((route) => route.state !== undefined);
  return { focused: host === undefined ? layout.outlet : readTabs(host.state!, stacks), stacks };
}

const sameKeys = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((key, index) => key === right[index]);

/** Compares each outlet's router stack with the native stack the container reported. */
export function diffOutlets(snapshot: DevtoolsSnapshot): SnapshotDiff {
  const native = readNative(snapshot.layout, snapshot.actual);
  const { layout } = snapshot;
  const ids = layout.kind === "tabs" ? layout.tabs : [layout.outlet, ...(layout.tabs ?? [])];
  const outlets = ids.map((id): OutletDiff => {
    const router = snapshot.expected[id] ?? [];
    const reported = native.stacks[id];
    if (reported === undefined) return { id, status: "unmounted", router, native: undefined };
    return { id, status: sameKeys(router, reported) ? "in-sync" : "out-of-sync", router, native: reported };
  });
  const focusInSync =
    (layout.kind === "stack" && layout.tabs === undefined) ||
    native.focused === undefined ||
    // Without the tabs screen shown, the root stack is focused whatever tab the router keeps.
    (layout.kind === "stack" && native.focused === layout.outlet) ||
    native.focused === snapshot.focused;
  return {
    inSync: focusInSync && outlets.every((outlet) => outlet.status !== "out-of-sync"),
    focus: { router: snapshot.focused, native: native.focused, inSync: focusInSync },
    outlets,
  };
}

/** A window's router stacks, the native stacks they should produce, and what native reported. */
export function snapshotOf(
  windowId: string,
  tree: OutletTree,
  layout: NativeLayout,
  actual: NativeState | undefined,
): DevtoolsSnapshot {
  const snapshot = tree.snapshot();
  const outlets: DevtoolsSnapshot["outlets"] = {};
  const expected: DevtoolsSnapshot["expected"] = {};
  for (const [id, entries] of Object.entries(snapshot.outlets)) {
    outlets[id] = entries.map(({ nativeKey, href, status }) => ({ nativeKey, href, status }));
    expected[id] = visibleNativeKeys(entries);
  }
  return { windowId, layout, focused: snapshot.focused, outlets, expected, actual };
}

/**
 * The outlet whose top screen the user sees. The router keeps its last tab focused while a screen
 * is pushed over the tabs on the root stack, but then the root stack is what shows.
 */
export function shownOutlet(
  layout: NativeLayout,
  outlets: Readonly<Record<string, readonly { href: string; host?: boolean }[]>>,
  focused: string,
): string {
  if (layout.kind !== "stack" || layout.tabs === undefined) return focused;
  const top = outlets[layout.outlet]?.at(-1);
  return top === undefined || top.host === true ? focused : layout.outlet;
}
