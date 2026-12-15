import "../../test/register";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createOutletTree, type OutletTree } from "../history/outletHistory";
import { deriveOutletLayout } from "../history/outletLayout";
import { createRootRoute, createRoute } from "../router/route";
import { createReconciler, NATIVE_KEY_PARAM, type NativeAction, type NativeState, type Reconciler } from "./reconciler";

const FEED = "/_tabs/feed";
const NOTES = "/_tabs/notes";
const tabs = [FEED, NOTES];

function appTree() {
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/" });
  const layout = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" });
  const feed = createRoute({ getParentRoute: () => layout, path: "feed" });
  const feedIndex = createRoute({ getParentRoute: () => feed, path: "/" });
  const notes = createRoute({ getParentRoute: () => layout, path: "notes" });
  const notesIndex = createRoute({ getParentRoute: () => notes, path: "/" });
  const note = createRoute({ getParentRoute: () => notes, path: "$id" });
  const share = createRoute({ getParentRoute: () => notes, path: "share", presentation: "sheet" });
  return root.addChildren([
    home,
    layout.addChildren([feed.addChildren([feedIndex]), notes.addChildren([notesIndex, note, share])]),
  ]);
}

/**
 * A React Navigation stand-in: a root stack whose tabs screen mounts a tab navigator, whose
 * tabs mount their stack on first visit.
 */
class FakeNavigation {
  root: string[];
  focused: string | undefined;
  stacks: Record<string, string[] | undefined> = {};
  routeKeys = 0;

  constructor(private tree: OutletTree) {
    this.root = [tree.snapshot().outlets.main![0]!.nativeKey];
  }

  tabRoot(tab: string) {
    return this.tree.snapshot().outlets[tab]![0]!.nativeKey;
  }

  get hostKey() {
    return this.tree.snapshot().outlets.main!.find((entry) => entry.host)?.nativeKey;
  }

  screens(keys: string[]) {
    return keys.map((nativeKey) => ({
      name: "Screen",
      key: `Screen-${++this.routeKeys}`,
      params: { [NATIVE_KEY_PARAM]: nativeKey },
    }));
  }

  state(): NativeState {
    return {
      type: "stack",
      key: "root",
      index: this.root.length - 1,
      routes: this.screens(this.root).map((route) => {
        if (route.params[NATIVE_KEY_PARAM] !== this.mountedHost) return route;
        return {
          ...route,
          state: {
            type: "tab",
            key: "tabs",
            index: tabs.indexOf(this.focused!),
            routes: tabs.map((name) => {
              const stack = this.stacks[name];
              const state =
                stack === undefined
                  ? undefined
                  : { type: "stack", key: `stack-${name}`, index: stack.length - 1, routes: this.screens(stack) };
              return { name, key: `tab-${name}`, state };
            }),
          },
        };
      }),
    };
  }

  mountedHost: string | undefined;
  /** Reports the tabs screen before its tab navigator mounts. */
  deferMount = false;

  /** The tabs screen mounts its navigator on the focused tab once it is on the root stack. */
  mount() {
    const host = this.root.find((key) => key === this.hostKey);
    if (host === this.mountedHost) return;
    this.mountedHost = host;
    this.stacks = {};
    this.focused = host === undefined ? undefined : this.tree.snapshot().focused;
    if (this.focused !== undefined) this.stacks[this.focused] = [this.tabRoot(this.focused)];
  }

  apply(action: NativeAction) {
    if (action.type === "JUMP_TO") {
      this.focused = action.payload.name;
      this.stacks[this.focused] ??= [this.tabRoot(this.focused)];
      return;
    }
    const stack = action.target === "root" ? this.root : this.stacks[action.target.replace("stack-", "")]!;
    if (action.type === "PUSH") stack.push(action.payload.params[NATIVE_KEY_PARAM]);
    if (action.type === "POP") stack.splice(stack.length - action.payload.count);
    if (action.type === "RESET") {
      stack.splice(0, stack.length, ...action.payload.routes.map((route) => route.params[NATIVE_KEY_PARAM]));
    }
    if (!this.deferMount) this.mount();
  }
}

let tree: OutletTree;
let native: FakeNavigation;
let pending: NativeAction[];
let dispatched: NativeAction[];
let reconciler: Reconciler;

beforeEach(() => {
  const { options, layout } = deriveOutletLayout(appTree(), "/");
  tree = createOutletTree(options);
  native = new FakeNavigation(tree);
  pending = [];
  dispatched = [];
  reconciler = createReconciler({
    tree,
    layout,
    dispatch: (action) => {
      pending.push(action);
      dispatched.push(action);
    },
    schedule: (task) => task(),
    whenQuiet: () => () => {},
  });
  reconciler.ready(native.state());
});

function flush() {
  while (pending.length > 0) {
    for (const action of pending.splice(0)) native.apply(action);
    reconciler.onStateChange(native.state());
  }
}

function navigate(href: string) {
  const history = tree.history();
  history.push(href);
  tree.commit(history.location.state.__TSR_key!, []);
  flush();
}

const keys = (outlet: string) => tree.snapshot().outlets[outlet]!.map((entry) => entry.nativeKey);

describe("reconciler for a root stack hosting tabs", () => {
  it("navigating into a tab pushes the tabs screen, then the target onto the tab's stack", () => {
    navigate("/notes/7");
    expect(native.root).toEqual(keys("main"));
    expect(native.focused).toBe(NOTES);
    expect(native.stacks[NOTES]).toEqual(keys(NOTES));
    expect(dispatched.map((action) => `${action.type} ${action.target}`)).toEqual(["PUSH root", `PUSH stack-${NOTES}`]);
  });

  it("pushes into a tab once a tabs screen that mounts late reports its tabs", () => {
    native.deferMount = true;
    navigate("/notes/7");
    expect(native.stacks[NOTES]).toBeUndefined();
    native.deferMount = false;
    native.mount();
    reconciler.onStateChange(native.state());
    flush();
    expect(native.stacks[NOTES]).toEqual(keys(NOTES));
  });

  it("a native tab tap writes the focused tab back and moves the location", () => {
    navigate("/notes/7");
    dispatched.length = 0;
    native.apply({ type: "JUMP_TO", payload: { name: FEED }, target: "tabs" });
    reconciler.onStateChange(native.state());
    flush();
    expect(tree.snapshot().focused).toBe(FEED);
    expect(tree.history().location.href).toBe("/feed");
    expect(dispatched).toEqual([]);
  });

  it("a swipe-back inside a tab pops that tab's entry", () => {
    navigate("/notes/7");
    native.stacks[NOTES]!.pop();
    reconciler.onStateChange(native.state());
    flush();
    expect(tree.snapshot().outlets[NOTES]!.map((entry) => entry.href)).toEqual(["/notes"]);
    expect(tree.history().location.href).toBe("/notes");
  });

  it("a sheet swipe-down removes only the modal entries", () => {
    navigate("/notes/7");
    navigate("/notes/share");
    expect(native.root).toHaveLength(3);
    dispatched.length = 0;
    native.root.pop();
    reconciler.onStateChange(native.state());
    flush();
    expect(tree.snapshot().outlets.main!.map((entry) => entry.modal === true)).toEqual([false, false]);
    expect(tree.snapshot().outlets[NOTES]!.map((entry) => entry.href)).toEqual(["/notes", "/notes/7"]);
    expect(tree.history().location.href).toBe("/notes/7");
    expect(dispatched).toEqual([]);
  });

  it("navigating to another tab while a sheet is up dismisses it, then switches tabs", () => {
    navigate("/notes/7");
    navigate("/notes/share");
    dispatched.length = 0;
    navigate("/feed");
    expect(dispatched.map((action) => action.type)).toEqual(["POP", "JUMP_TO"]);
    expect(native.root).toEqual(keys("main"));
    expect(native.focused).toBe(FEED);
    expect(tree.history().location.href).toBe("/feed");
  });

  it("swiping back from the tabs screen to the root stack's first screen writes back", () => {
    navigate("/notes/7");
    native.root.pop();
    native.mount();
    reconciler.onStateChange(native.state());
    flush();
    expect(tree.snapshot().outlets.main).toHaveLength(1);
    expect(tree.history().location.href).toBe("/");
  });
});

it("targets nested tab changes at their mounted navigator and ignores unrelated tab hosts", () => {
  const ids = ["home", "account", "inbox", "sent", "other"];
  const tree = createOutletTree({
    tabs: ids.map((id) => ({ id, root: "/" + id })),
    resolve: (href) => ({ outlet: href.slice(1), ancestors: [] }),
  });
  tree.tabSelected("inbox");
  const screen = (id: string, state?: NativeState) => ({
    name: "Screen",
    key: id,
    params: { [NATIVE_KEY_PARAM]: tree.snapshot().outlets[id]![0]!.nativeKey },
    state,
  });
  const inner: NativeState = {
    type: "tab",
    key: "mail",
    index: 0,
    routes: ["inbox", "sent"].map((name) => ({ name, key: name })),
  };
  const outer: NativeState = {
    type: "tab",
    key: "outer",
    index: 1,
    routes: [
      { name: "home", key: "home" },
      {
        name: "account",
        key: "account",
        state: { type: "stack", key: "account-stack", index: 0, routes: [screen("account", inner)] },
      },
    ],
  };
  const actions: NativeAction[] = [];
  const reconciler = createReconciler({
    tree,
    layout: { kind: "tabs", tabs: ids, parentsByTab: { inbox: "account", sent: "account" } },
    dispatch: (action) => actions.push(action),
    schedule: (task) => task(),
  });
  reconciler.ready(outer);
  expect(actions).toEqual([]);
  tree.tabSelected("sent");
  expect(actions).toEqual([{ type: "JUMP_TO", payload: { name: "sent" }, target: "mail" }]);
  inner.index = 1;
  reconciler.onStateChange(outer);
  tree.tabSelected("other");
  expect(actions).toHaveLength(1);
  reconciler.dispose();
});
