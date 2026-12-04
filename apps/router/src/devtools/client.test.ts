import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

// Nitro UI's networking WebSocket: listener registration instead of `on*` properties.
const { FakeSocket } = vi.hoisted(() => {
  class FakeSocket {
    static last: FakeSocket | undefined;
    sent: string[] = [];
    closed = false;
    private opened: (() => void)[] = [];
    private closedListeners: (() => void)[] = [];
    constructor(public url: string) {
      FakeSocket.last = this;
    }
    addOnOpenedListener(listener: () => void) {
      this.opened.push(listener);
      return { remove: () => (this.opened = this.opened.filter((l) => l !== listener)) };
    }
    addOnClosedListener(listener: () => void) {
      this.closedListeners.push(listener);
      return { remove: () => (this.closedListeners = this.closedListeners.filter((l) => l !== listener)) };
    }
    addOnErrorListener() {
      return { remove() {} };
    }
    addOnMessageReceivedListener() {
      return { remove() {} };
    }
    async send(data: string) {
      this.sent.push(data);
    }
    close() {
      this.closed = true;
    }
    open() {
      for (const listener of this.opened) listener();
    }
    drop() {
      for (const listener of this.closedListeners) listener();
    }
    snapshots(): DevtoolsSnapshot[] {
      return this.sent.map((data) => JSON.parse(data).snapshot);
    }
  }
  return { FakeSocket };
});

vi.mock("nitro-networking", () => ({ WebSocket: FakeSocket }));
import { createOutletTree } from "../history/outletHistory";
import { NATIVE_KEY_PARAM } from "../native/reconciler";
import { connectDevtools, DEFAULT_DEVTOOLS_PORT } from "./client";
import type { DevtoolsSnapshot } from "./model";

function createTree() {
  return createOutletTree({
    tabs: [{ id: "a", root: "/a" }],
    resolve: () => ({ outlet: "a", ancestors: [] }),
  });
}

describe("connectDevtools", () => {
  beforeEach(() => {
    vi.stubGlobal("__DEV__", true);
    // What nitro-router/plugin defines when `devtools` is on.
    vi.stubGlobal("__NITRO_ROUTER_DEVTOOLS_PORT__", DEFAULT_DEVTOOLS_PORT);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    FakeSocket.last = undefined;
  });

  it("stays off when the plugin did not turn devtools on", () => {
    vi.stubGlobal("__NITRO_ROUTER_DEVTOOLS_PORT__", undefined);
    const devtools = connectDevtools({ windowId: "main", tree: createTree(), layout: { kind: "stack", outlet: "a" } });
    expect(FakeSocket.last).toBeUndefined();
    devtools.dispose();
  });

  it("connects to the bus on the plugin's port", () => {
    const devtools = connectDevtools({ windowId: "main", tree: createTree(), layout: { kind: "stack", outlet: "a" } });
    expect(FakeSocket.last?.url).toBe(`ws://127.0.0.1:${DEFAULT_DEVTOOLS_PORT}/__nitro-router/bus?role=app`);
    devtools.dispose();
  });

  it("publishes the tree, expected and actual native state on open, commit and native change", () => {
    const tree = createTree();
    const devtools = connectDevtools({ windowId: "main", tree, layout: { kind: "stack", outlet: "a" } });
    const socket = FakeSocket.last!;
    expect(socket.sent).toEqual([]);
    socket.open();
    const [first] = socket.snapshots();
    const rootKey = tree.snapshot().outlets.a![0]!.nativeKey;
    expect(first).toMatchObject({ windowId: "main", focused: "a", expected: { a: [rootKey] } });
    expect(first!.actual).toBeUndefined();
    expect(first!.outlets.a).toEqual([{ nativeKey: rootKey, href: "/a", status: "committed" }]);

    tree.history().push("/a/next");
    expect(socket.snapshots().at(-1)!.outlets.a).toHaveLength(2);

    const actual = {
      key: "stack",
      index: 0,
      routes: [{ name: "Screen", key: "r1", params: { [NATIVE_KEY_PARAM]: rootKey } }],
    };
    devtools.reportNative(actual);
    expect(socket.snapshots().at(-1)!.actual).toEqual(actual);

    devtools.dispose();
    const count = socket.sent.length;
    tree.history().push("/a/other");
    expect(socket.sent.length).toBe(count);
    expect(socket.closed).toBe(true);
  });

  it("does nothing when __DEV__ is false", () => {
    vi.stubGlobal("__DEV__", false);
    const devtools = connectDevtools({ windowId: "main", tree: createTree(), layout: { kind: "stack", outlet: "a" } });
    expect(FakeSocket.last).toBeUndefined();
    devtools.reportNative(undefined);
    devtools.dispose();
  });
});
