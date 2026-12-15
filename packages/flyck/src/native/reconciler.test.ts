import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createOutletTree, type OutletTree } from "../history/outletHistory";
import { createReconciler, NATIVE_KEY_PARAM, type NativeAction, type NativeState } from "./reconciler";

const tabs = ["a", "b"];

function createTree() {
  return createOutletTree({
    tabs: tabs.map((id) => ({ id, root: `/s/demo/${id}` })),
    slots: [{ id: "player", root: "/s/demo/player" }],
    resolve(href) {
      const [, , space, tab, id] = href.split("/");
      return { outlet: tab!, ancestors: id === undefined ? [] : [`/s/${space}/${tab}`] };
    },
  });
}

/** A minimal React Navigation stand-in: a tab navigator whose tabs mount a stack on first visit. */
class FakeNavigation {
  focused = 0;
  stacks: (string[] | undefined)[] = [];
  routeKeys = 0;
  actions: NativeAction[] = [];

  constructor(private tree: OutletTree) {
    this.stacks = tabs.map((tab, index) => (index === 0 ? [this.rootKey(tab)] : undefined));
  }

  rootKey(tab: string) {
    return this.tree.snapshot().outlets[tab]![0]!.nativeKey;
  }

  state(): NativeState {
    return {
      type: "tab",
      key: "tabs",
      index: this.focused,
      routes: tabs.map((name, index) => {
        const stack = this.stacks[index];
        return {
          name,
          key: `tab-${name}`,
          state:
            stack === undefined
              ? undefined
              : {
                  type: "stack",
                  key: `stack-${name}`,
                  index: stack.length - 1,
                  // React Navigation generates its own route keys on PUSH.
                  routes: stack.map((nativeKey) => ({
                    name: "Screen",
                    key: `Screen-${++this.routeKeys}`,
                    params: { [NATIVE_KEY_PARAM]: nativeKey },
                  })),
                },
        };
      }),
    };
  }

  apply(action: NativeAction) {
    this.actions.push(action);
    if (action.type === "JUMP_TO") {
      this.focused = tabs.indexOf(action.payload.name);
      this.stacks[this.focused] ??= [this.rootKey(action.payload.name)];
      return;
    }
    const index = tabs.findIndex((tab) => `stack-${tab}` === action.target);
    const stack = this.stacks[index]!;
    if (action.type === "PUSH") stack.push(action.payload.params[NATIVE_KEY_PARAM]);
    if (action.type === "POP") stack.splice(stack.length - action.payload.count);
    if (action.type === "RESET") {
      this.stacks[index] = action.payload.routes.map((route) => route.params[NATIVE_KEY_PARAM]);
    }
  }
}

let tree: OutletTree;
let native: FakeNavigation;
let pending: NativeAction[];
let settle: (() => void) | undefined;

function setup() {
  tree = createTree();
  native = new FakeNavigation(tree);
  pending = [];
  const reconciler = createReconciler({
    tree,
    layout: { kind: "tabs", tabs },
    dispatch: (action) => pending.push(action),
    schedule: (task) => task(),
    whenQuiet: (task) => {
      settle = task;
      return () => {
        if (settle === task) settle = undefined;
      };
    },
  });
  reconciler.ready(native.state());
  return reconciler;
}

/** Applies queued dispatches to the fake navigator, then reports only the final state. */
function flush(reconciler: ReturnType<typeof setup>) {
  while (pending.length > 0) {
    for (const action of pending.splice(0)) native.apply(action);
    reconciler.onStateChange(native.state());
  }
}

function pushCommitted(href: string) {
  const history = tree.history();
  history.push(href);
  tree.commit(history.location.state.__TSR_key!, []);
}

const keys = (tab: string) => tree.snapshot().outlets[tab]!.map((entry) => entry.nativeKey);

describe("reconciler", () => {
  let reconciler: ReturnType<typeof setup>;
  beforeEach(() => {
    reconciler = setup();
  });

  it("a state equal to what a reconciler push expects produces no write-back", () => {
    pushCommitted("/s/demo/a/1");
    flush(reconciler);
    expect(native.stacks[0]).toEqual(keys("a"));
    expect(keys("a")).toHaveLength(2);
  });

  it("an intermediate state between two queued pushes is not read as a user pop", () => {
    pushCommitted("/s/demo/a/1");
    pushCommitted("/s/demo/a/2");
    const [first, second] = pending.splice(0);
    native.apply(first!);
    native.apply(second!);
    // React Navigation reports the state after the first push only after both were dispatched.
    native.stacks[0]!.pop();
    reconciler.onStateChange(native.state());
    native.stacks[0]!.push(second!.type === "PUSH" ? second!.payload.params[NATIVE_KEY_PARAM] : "");
    reconciler.onStateChange(native.state());
    expect(pending).toEqual([]);
    expect(native.actions.map((action) => action.type)).toEqual(["PUSH", "PUSH"]);
    expect(keys("a")).toHaveLength(3);
    expect(native.stacks[0]).toEqual(keys("a"));
  });

  it("a native pop is written back to the tree", () => {
    pushCommitted("/s/demo/a/1");
    flush(reconciler);
    native.stacks[0]!.pop();
    reconciler.onStateChange(native.state());
    expect(keys("a")).toHaveLength(1);
    expect(pending).toEqual([]);
  });

  it("matches native screens by the native-key param, not React Navigation's generated keys", () => {
    pushCommitted("/s/demo/a/1");
    flush(reconciler);
    // Every state() call generates fresh `Screen-…` route keys.
    reconciler.onStateChange(native.state());
    expect(keys("a")).toHaveLength(2);
    expect(pending).toEqual([]);
  });

  it("a search-only replace on a mounted entry dispatches nothing", () => {
    pushCommitted("/s/demo/a/1");
    flush(reconciler);
    const count = native.actions.length;
    tree.history().replace("/s/demo/a/1?sort=new");
    tree.commit(tree.history().location.state.__TSR_key!, []);
    flush(reconciler);
    expect(native.actions).toHaveLength(count);
  });

  it("a navigation to an unvisited tab jumps first and pushes once its stack appears", () => {
    pushCommitted("/s/demo/b/7");
    expect(pending.map((action) => action.type)).toEqual(["JUMP_TO"]);
    native.apply(pending.shift()!);
    const tabSelected = vi.spyOn(tree, "tabSelected");
    const nativePopped = vi.spyOn(tree, "nativePopped");
    reconciler.onStateChange(native.state());
    expect(tabSelected).not.toHaveBeenCalled();
    expect(nativePopped).not.toHaveBeenCalled();
    // The stack's initial route is expected, not a native change.
    expect(keys("b")).toHaveLength(2);
    expect(pending.map((action) => action.type)).toEqual(["PUSH"]);
    flush(reconciler);
    expect(native.focused).toBe(1);
    expect(native.stacks[1]).toEqual(keys("b"));
  });

  it("resyncs when an expected state never arrives because native dropped a screen", () => {
    pushCommitted("/s/demo/a/1");
    flush(reconciler);
    tree.history().back();
    pushCommitted("/s/demo/a/2");
    // POP then PUSH were dispatched; native applied both, then a spurious native pop removed the push.
    for (const action of pending.splice(0)) native.apply(action);
    native.stacks[0]!.pop();
    reconciler.onStateChange(native.state());
    expect(pending).toEqual([]);
    settle!();
    expect(pending.map((action) => action.type)).toEqual(["PUSH"]);
    flush(reconciler);
    expect(native.stacks[0]).toEqual(keys("a"));
    expect(keys("a")).toHaveLength(2);
  });

  it("a replace that changes the route keeps the old screen until the new one commits", () => {
    const actions: NativeAction[] = [];
    const slotTree = createTree();
    const slot = createReconciler({
      tree: slotTree,
      layout: { kind: "stack", outlet: "player" },
      dispatch: (action) => actions.push(action),
      schedule: (task) => task(),
      whenQuiet: () => () => {},
    });
    const root = slotTree.snapshot().outlets.player![0]!.nativeKey;
    slot.ready({
      type: "stack",
      key: "root",
      index: 0,
      routes: [{ name: "Screen", key: "Screen-1", params: { [NATIVE_KEY_PARAM]: root } }],
    });
    const history = slotTree.history({ slot: "player" });
    history.replace("/s/other/player");
    expect(actions).toEqual([]);
    slotTree.commit(history.location.state.__TSR_key!, []);
    const replacement = slotTree.snapshot().outlets.player![0]!.nativeKey;
    expect(actions).toEqual([
      {
        type: "RESET",
        payload: { index: 0, routes: [{ name: "Screen", params: { [NATIVE_KEY_PARAM]: replacement } }] },
        target: "root",
      },
    ]);
  });

  it("dispatches nothing and cancels its quiet check after dispose", () => {
    pushCommitted("/s/demo/a/1");
    expect(settle).toBeDefined();
    reconciler.dispose();
    expect(settle).toBeUndefined();
    pending.splice(0);
    pushCommitted("/s/demo/a/2");
    expect(pending).toEqual([]);
  });

  it("a native tab selection moves the tree's focus", () => {
    native.focused = 1;
    native.stacks[1] = [native.rootKey("b")];
    reconciler.onStateChange(native.state());
    expect(tree.snapshot().focused).toBe("b");
    expect(pending).toEqual([]);
  });

  it("a router pop dispatches a native pop", () => {
    pushCommitted("/s/demo/a/1");
    flush(reconciler);
    tree.history().back();
    expect(pending).toEqual([{ type: "POP", payload: { count: 1 }, target: "stack-a" }]);
  });

  it("a native pop that races a router push takes the pushed screen with it instead of bringing the popped one back", () => {
    pushCommitted("/s/demo/a/1");
    flush(reconciler);
    pushCommitted("/s/demo/a/2");
    expect(pending.map((action) => action.type)).toEqual(["PUSH"]);
    // The user swiped back from /1 before native showed /2.
    pending.splice(0);
    native.stacks[0]!.pop();
    reconciler.onStateChange(native.state());
    expect(keys("a")).toEqual([native.rootKey("a")]);
    expect(pending).toEqual([]);
    expect(native.stacks[0]).toEqual(keys("a"));
  });

  it("rapid pushes, backs and replaces end with native matching the tree and nothing written back", () => {
    const nativePopped = vi.spyOn(tree, "nativePopped");
    const history = tree.history();
    const replaceCommitted = (href: string) => {
      history.replace(href);
      tree.commit(history.location.state.__TSR_key!, []);
    };
    const steps: (() => void)[] = [
      () => pushCommitted("/s/demo/a/1"),
      () => pushCommitted("/s/demo/a/2"),
      () => history.back(),
      () => replaceCommitted("/s/demo/a/3"),
      () => pushCommitted("/s/demo/a/4"),
      () => history.go(-2),
      () => pushCommitted("/s/demo/a/5"),
      () => replaceCommitted("/s/demo/a/5?tab=x"),
    ];
    // Native applies each batch, but reports only every other one, as React Navigation may.
    steps.forEach((step, index) => {
      step();
      for (const action of pending.splice(0)) native.apply(action);
      if (index % 2 === 1) reconciler.onStateChange(native.state());
    });
    flush(reconciler);
    reconciler.onStateChange(native.state());
    expect(nativePopped).not.toHaveBeenCalled();
    expect(native.stacks[0]).toEqual(keys("a"));
    expect(tree.snapshot().outlets.a!.map((entry) => entry.href)).toEqual(["/s/demo/a", "/s/demo/a/5?tab=x"]);
  });

  it("a pending entry is not shown until it commits", () => {
    tree.history().push("/s/demo/a/1");
    expect(pending).toEqual([]);
  });
});

describe("reconciler for a single stack", () => {
  it("drives a slot's root stack", () => {
    const slotTree = createTree();
    const actions: NativeAction[] = [];
    const reconciler = createReconciler({
      tree: slotTree,
      layout: { kind: "stack", outlet: "player" },
      dispatch: (action) => actions.push(action),
      schedule: (task) => task(),
    });
    const root = slotTree.snapshot().outlets.player![0]!.nativeKey;
    reconciler.ready({
      type: "stack",
      key: "root",
      index: 0,
      routes: [{ name: "Screen", key: "Screen-1", params: { [NATIVE_KEY_PARAM]: root } }],
    });
    const history = slotTree.history({ slot: "player" });
    history.push("/s/demo/player/queue");
    slotTree.commit(history.location.state.__TSR_key!, []);
    expect(actions).toEqual([
      {
        type: "PUSH",
        payload: { name: "Screen", params: { [NATIVE_KEY_PARAM]: slotTree.snapshot().outlets.player![1]!.nativeKey } },
        target: "root",
      },
    ]);
  });
});
