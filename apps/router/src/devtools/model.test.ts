import { describe, expect, it } from "vite-plus/test";
import { NATIVE_KEY_PARAM, type NativeLayout, type NativeState } from "../native/reconciler";
import { diffOutlets, shownOutlet, type DevtoolsSnapshot } from "./model";

const screen = (key: string) => ({ name: "Screen", key: `route-${key}`, params: { [NATIVE_KEY_PARAM]: key } });
const stack = (...keys: string[]): NativeState => ({
  type: "stack",
  key: `stack-${keys[0]}`,
  index: keys.length - 1,
  routes: keys.map(screen),
});

function snapshot(actual: NativeState | undefined): DevtoolsSnapshot {
  return {
    windowId: "main",
    layout: { kind: "tabs", tabs: ["a", "b"] },
    focused: "a",
    outlets: {
      a: [
        { nativeKey: "n1", href: "/a", status: "committed" },
        { nativeKey: "n2", href: "/a/1", status: "committed" },
      ],
      b: [{ nativeKey: "n3", href: "/b", status: "committed" }],
    },
    expected: { a: ["n1", "n2"], b: ["n3"] },
    actual,
  };
}

const tabsState = (index: number, a?: NativeState, b?: NativeState): NativeState => ({
  type: "tab",
  key: "tabs",
  index,
  routes: [
    { name: "a", key: "tab-a", state: a },
    { name: "b", key: "tab-b", state: b },
  ],
});

describe("diffOutlets", () => {
  it("reports a matching snapshot as in sync", () => {
    const diff = diffOutlets(snapshot(tabsState(0, stack("n1", "n2"))));
    expect(diff.inSync).toBe(true);
    expect(diff.outlets.map((outlet) => [outlet.id, outlet.status])).toEqual([
      ["a", "in-sync"],
      ["b", "unmounted"],
    ]);
  });

  it("flags an outlet whose native stack differs from the router stack", () => {
    const diff = diffOutlets(snapshot(tabsState(0, stack("n1"))));
    expect(diff.inSync).toBe(false);
    const a = diff.outlets.find((outlet) => outlet.id === "a");
    expect(a).toMatchObject({ status: "out-of-sync", router: ["n1", "n2"], native: ["n1"] });
  });

  it("flags a focused tab that differs natively", () => {
    const diff = diffOutlets(snapshot(tabsState(1, stack("n1", "n2"), stack("n3"))));
    expect(diff.focus).toEqual({ router: "a", native: "b", inSync: false });
    expect(diff.inSync).toBe(false);
  });

  it("treats a container that has not reported yet as pending, not out of sync", () => {
    const diff = diffOutlets(snapshot(undefined));
    expect(diff.inSync).toBe(true);
    expect(diff.outlets.every((outlet) => outlet.status === "unmounted")).toBe(true);
  });

  it("reads a single stack layout", () => {
    const single: DevtoolsSnapshot = {
      ...snapshot(stack("n1", "n9")),
      layout: { kind: "stack", outlet: "a" },
      outlets: { a: snapshot(undefined).outlets.a! },
      expected: { a: ["n1", "n2"] },
    };
    const diff = diffOutlets(single);
    expect(diff.focus.inSync).toBe(true);
    expect(diff.outlets).toEqual([expect.objectContaining({ id: "a", status: "out-of-sync", native: ["n1", "n9"] })]);
  });
});

describe("shownOutlet", () => {
  const layout: NativeLayout = { kind: "stack", outlet: "main", tabs: ["/_tabs/notes", "/_tabs/settings"] };
  const tabs = { nativeKey: "n1", href: "/notes", host: true };

  it("is the focused tab while the tabs screen is on top of the root stack", () => {
    const outlets = { main: [tabs], "/_tabs/notes": [{ nativeKey: "n2", href: "/notes" }] };
    expect(shownOutlet(layout, outlets, "/_tabs/notes")).toBe("/_tabs/notes");
  });

  it("is the root stack when a screen is pushed over the tabs, whatever tab the router keeps", () => {
    const outlets = { main: [tabs, { nativeKey: "n3", href: "/login" }], "/_tabs/notes": [] };
    expect(shownOutlet(layout, outlets, "/_tabs/notes")).toBe("main");
  });

  it("is the focused outlet in a tabs-only or single-stack layout", () => {
    expect(shownOutlet({ kind: "tabs", tabs: ["a", "b"] }, { a: [], b: [] }, "b")).toBe("b");
    expect(shownOutlet({ kind: "stack", outlet: "main" }, { main: [] }, "main")).toBe("main");
  });
});
