import { nativeKeyOf, type NativeLayout, type NativeState } from "../native/reconciler";

/** The parts of an outlet entry the panel shows; JSON-safe. */
export interface DevtoolsEntry {
  nativeKey: string;
  href: string;
  status: "pending" | "committed";
}

/** What the app publishes after every commit and native change. */
export interface DevtoolsSnapshot {
  windowId: string;
  layout: NativeLayout;
  /** The router's focused outlet. */
  focused: string;
  outlets: Record<string, DevtoolsEntry[]>;
  /** Native keys the reconciler drives each outlet's stack towards. */
  expected: Record<string, string[]>;
  /** The container's last reported state, undefined until it reports. */
  actual: NativeState | undefined;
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

function readNative(layout: NativeLayout, state: NativeState | undefined) {
  const stacks: Record<string, string[]> = {};
  if (state === undefined) return { focused: undefined, stacks };
  if (layout.kind === "stack") {
    stacks[layout.outlet] = keysOf(state);
    return { focused: layout.outlet, stacks };
  }
  for (const route of state.routes) if (route.state !== undefined) stacks[route.name] = keysOf(route.state);
  return { focused: state.routes[state.index]?.name, stacks };
}

const sameKeys = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((key, index) => key === right[index]);

/** Compares each outlet's router stack with the native stack the container reported. */
export function diffOutlets(snapshot: DevtoolsSnapshot): SnapshotDiff {
  const native = readNative(snapshot.layout, snapshot.actual);
  const ids = snapshot.layout.kind === "tabs" ? snapshot.layout.tabs : [snapshot.layout.outlet];
  const outlets = ids.map((id): OutletDiff => {
    const router = snapshot.expected[id] ?? [];
    const reported = native.stacks[id];
    if (reported === undefined) return { id, status: "unmounted", router, native: undefined };
    return { id, status: sameKeys(router, reported) ? "in-sync" : "out-of-sync", router, native: reported };
  });
  const focusInSync =
    snapshot.layout.kind === "stack" || native.focused === undefined || native.focused === snapshot.focused;
  return {
    inSync: focusInSync && outlets.every((outlet) => outlet.status !== "out-of-sync"),
    focus: { router: snapshot.focused, native: native.focused, inSync: focusInSync },
    outlets,
  };
}
