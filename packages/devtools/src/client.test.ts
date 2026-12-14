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
    private messageListeners: ((data: string) => void)[] = [];
    addOnMessageReceivedListener(listener: (data: string) => void) {
      this.messageListeners.push(listener);
      return { remove: () => (this.messageListeners = this.messageListeners.filter((l) => l !== listener)) };
    }
    receive(data: string) {
      for (const listener of this.messageListeners) listener(data);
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
    snapshots(): DevtoolsAppSnapshot[] {
      return this.sent
        .map((data) => JSON.parse(data))
        .filter((message) => message.type === "snapshot")
        .map((message) => message.snapshot);
    }
  }
  return { FakeSocket };
});

vi.mock("nitro-networking", () => ({ WebSocket: FakeSocket }));
import { createOutletTree, provideThemeStyles, type StyledViewInspector } from "flyck/kit";
import { NATIVE_KEY_PARAM } from "flyck/kit";
import { createRouter, type AnyFlyck } from "flyck";
import { createRootRoute, createRoute } from "flyck";
import { firstLoadSettled } from "flyck/kit";
import { databaseFromClient } from "../../db/src/database";
import { rawFixture } from "../../db/test/fixtures/turso";
import { connectDevtools, DEFAULT_DEVTOOLS_PORT } from "./client";
import { deviceFeed } from "./deviceFeed";
import { overlayVisible, setOverlayVisible } from "./overlayState";
import type { DevtoolsAppSnapshot } from "./protocol";
import { NitroModules } from "nitro-core";
// auth — begin
import { defineExtension, currentAuth, publishAuth } from "flyck/kit";
import { publishInstrumentation } from "flyck/kit";
// auth — end

function createTree() {
  return createOutletTree({
    tabs: [{ id: "a", root: "/a" }],
    resolve: () => ({ outlet: "a", ancestors: [] }),
  });
}

describe("connectDevtools", () => {
  beforeEach(() => {
    vi.stubGlobal("__DEV__", true);
    // What flyck/plugin defines when `devtools` is on.
    vi.stubGlobal("__FLYCK_DEVTOOLS_PORT__", DEFAULT_DEVTOOLS_PORT);
    vi.stubGlobal("__FLYCK_DEVTOOLS_TOKEN__", "session/token+1");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    FakeSocket.last = undefined;
  });

  it("shares the live development catalog and snapshot with the on-device tools", () => {
    const router = createRouter({ routeTree: createRootRoute() }) as unknown as AnyFlyck;
    const client = connectDevtools({
      windowId: "main",
      router,
      tree: createTree(),
      layout: { kind: "stack", outlet: "a" },
    });
    try {
      const socket = FakeSocket.last!;
      socket.open();
      const catalog = { env: [{ name: "PUBLIC_REGION", value: "eu", source: "process" }] };
      socket.receive(JSON.stringify({ type: "catalog", catalog }));
      expect(deviceFeed(router).read().catalog).toEqual(catalog);
      expect(deviceFeed(router).read().snapshot?.focused).toBe("a");
    } finally {
      client.dispose();
    }
    expect(deviceFeed(router).read().snapshot).toBeUndefined();
  });
  it("limits live tools to browser sessions and unwinds fetch interception before the profiler", () => {
    const original = globalThis.fetch;
    const router = createRouter({ routeTree: createRootRoute() }) as unknown as AnyFlyck;
    const client = connectDevtools({
      windowId: "main",
      router,
      tree: createTree(),
      layout: { kind: "stack", outlet: "a" },
    });
    const socket = FakeSocket.last!;
    const profiled = globalThis.fetch;
    const presence = (connected: boolean) => socket.receive(JSON.stringify({ type: "panels", connected }));
    try {
      socket.open();
      expect(socket.snapshots().at(-1)?.network).toBeUndefined();
      presence(true);
      expect(socket.snapshots().at(-1)?.network).toBeDefined();
      expect(socket.snapshots().at(-1)?.database).toBeDefined();
      expect(deviceFeed(router).read().snapshot?.network).toBeUndefined();
      expect(deviceFeed(router).read().snapshot?.database).toBeUndefined();
      expect(globalThis.fetch).not.toBe(profiled);
      presence(false);
      expect(socket.snapshots().at(-1)?.network).toBeUndefined();
      expect(socket.snapshots().at(-1)?.database).toBeUndefined();
      expect(globalThis.fetch).toBe(profiled);
      presence(true);
      socket.drop();
      expect(globalThis.fetch).toBe(profiled);
    } finally {
      client.dispose();
    }
    expect(globalThis.fetch).toBe(original);
  });

  it("does not install runtime tools on slot connections", () => {
    const router = createRouter({ routeTree: createRootRoute() }) as unknown as AnyFlyck;
    const client = connectDevtools({
      windowId: "main @detail",
      router,
      tree: createTree(),
      layout: { kind: "stack", outlet: "a" },
    });
    try {
      const socket = FakeSocket.last!;
      socket.open();
      socket.receive(JSON.stringify({ type: "panels", connected: true }));
      expect(socket.snapshots().at(-1)?.network).toBeUndefined();
      expect(socket.snapshots().at(-1)?.database).toBeUndefined();
    } finally {
      client.dispose();
    }
  });

  it("relays feature bus events and stops observing on dispose", () => {
    const devtools = connectDevtools({ windowId: "main", tree: createTree(), layout: { kind: "stack", outlet: "a" } });
    const socket = FakeSocket.last!;
    socket.open();
    const events = [
      { type: "exposure", experiment: "checkout", variant: "green", adapter: "custom" },
      { type: "purchase", name: "purchase", properties: { product: "premium" } },
    ] as const;
    for (const event of events) publishInstrumentation(event);
    expect(
      socket.sent
        .map((value) => JSON.parse(value))
        .filter((message) => message.type === "instrumentation")
        .map((message) => message.event),
    ).toEqual(events);
    devtools.dispose();
    const count = socket.sent.length;
    publishInstrumentation(events[0]);
    expect(socket.sent).toHaveLength(count);
  });

  it("stays off when the plugin did not turn devtools on", () => {
    vi.stubGlobal("__FLYCK_DEVTOOLS_PORT__", undefined);
    const devtools = connectDevtools({ windowId: "main", tree: createTree(), layout: { kind: "stack", outlet: "a" } });
    expect(FakeSocket.last).toBeUndefined();
    devtools.dispose();
  });

  it("connects to the bus on the plugin's port with the session token", () => {
    const devtools = connectDevtools({ windowId: "main", tree: createTree(), layout: { kind: "stack", outlet: "a" } });
    expect(FakeSocket.last?.url).toBe(
      `ws://127.0.0.1:${DEFAULT_DEVTOOLS_PORT}/__flyck/bus?role=app&token=session%2Ftoken%2B1`,
    );
    devtools.dispose();
  });

  it("publishes the tree, expected and actual native state on open, commit and native change", () => {
    vi.useFakeTimers();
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
    expect(socket.snapshots()).toHaveLength(1);

    const actual = {
      key: "stack",
      index: 0,
      routes: [{ name: "Screen", key: "r1", params: { [NATIVE_KEY_PARAM]: rootKey } }],
    };
    devtools.reportNative(undefined);
    devtools.reportNative(actual);
    vi.advanceTimersByTime(16);
    expect(socket.snapshots()).toHaveLength(2);
    expect(socket.snapshots().at(-1)!.outlets.a).toHaveLength(2);
    expect(socket.snapshots().at(-1)!.actual).toEqual(actual);

    devtools.dispose();
    const count = socket.sent.length;
    tree.history().push("/a/other");
    expect(socket.sent.length).toBe(count);
    expect(socket.closed).toBe(true);
  });

  // auth — begin
  it("publishes the session for the Session panel, without tokens, and again when it changes", async () => {
    vi.useFakeTimers();
    const remove = defineExtension({
      name: "test-auth",
      devtools: { panels: ["Session"], snapshot: () => ({ auth: currentAuth() }) },
    });
    publishAuth({ status: "signedIn", userId: "ada" });
    const devtools = connectDevtools({ windowId: "main", tree: createTree(), layout: { kind: "stack", outlet: "a" } });
    const socket = FakeSocket.last!;
    socket.open();
    expect(socket.snapshots().at(-1)!.auth).toEqual({ status: "signedIn", userId: "ada" });
    publishAuth({ status: "signedOut" });
    vi.advanceTimersByTime(16);
    expect(socket.snapshots().at(-1)!.auth).toEqual({ status: "signedOut" });
    expect(socket.sent.join("")).not.toContain("secret-token");
    remove();
    devtools.dispose();
  });
  // auth — end

  it("does nothing when __DEV__ is not defined", () => {
    vi.stubGlobal("__DEV__", undefined);
    const devtools = connectDevtools({ windowId: "main", tree: createTree(), layout: { kind: "stack", outlet: "a" } });
    expect(FakeSocket.last).toBeUndefined();
    devtools.dispose();
  });

  it("builds no snapshot while the bus is closed", () => {
    const tree = createTree();
    const devtools = connectDevtools({ windowId: "main", tree, layout: { kind: "stack", outlet: "a" } });
    const snapshot = vi.spyOn(tree, "snapshot");
    devtools.reportNative(undefined);
    devtools.reportNative(undefined);
    expect(snapshot).not.toHaveBeenCalled();
    FakeSocket.last!.open();
    expect(snapshot).toHaveBeenCalled();
    expect(FakeSocket.last!.snapshots()).toHaveLength(1);
    devtools.dispose();
  });

  it("bounds continuous updates and drops pending snapshots on disconnect and disposal", () => {
    vi.useFakeTimers();
    const tree = createTree();
    const devtools = connectDevtools({ windowId: "main", tree, layout: { kind: "stack", outlet: "a" } });
    const socket = FakeSocket.last!;
    socket.open();
    for (let i = 0; i < 32; i++) {
      devtools.reportNative(undefined);
      vi.advanceTimersByTime(1);
    }
    expect(socket.snapshots()).toHaveLength(3);
    devtools.reportNative(undefined);
    socket.drop();
    vi.advanceTimersByTime(2000);
    const next = FakeSocket.last!;
    next.open();
    expect(next.snapshots()).toHaveLength(1);
    devtools.reportNative(undefined);
    devtools.dispose();
    vi.advanceTimersByTime(100);
    expect(next.snapshots()).toHaveLength(1);
    expect(socket.snapshots()).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("includes pending style changes in a navigation snapshot without sending them twice", () => {
    vi.useFakeTimers();
    let inspector: StyledViewInspector | undefined;
    provideThemeStyles({
      setRootVariables() {},
      inspectStyledViews(target) {
        inspector = target;
        return () => {
          inspector = undefined;
        };
      },
    });
    const tree = createTree();
    const devtools = connectDevtools({ windowId: "main", tree, layout: { kind: "stack", outlet: "a" } });
    const socket = FakeSocket.last!;
    socket.open();
    inspector!.report({ id: "label", component: "Text", className: "text-lg", native: {} });
    vi.advanceTimersByTime(20);
    expect(socket.snapshots()).toHaveLength(1);
    tree.history().push("/a/next");
    vi.advanceTimersByTime(16);
    expect(socket.snapshots().at(-1)?.styles).toMatchObject([{ id: "label" }]);
    vi.advanceTimersByTime(100);
    expect(socket.snapshots()).toHaveLength(2);
    devtools.dispose();
  });

  it("picks a tapped styled view on the panel's command and releases the capture on dispose", async () => {
    vi.useFakeTimers();
    let inspector: StyledViewInspector | undefined;
    provideThemeStyles({
      setRootVariables() {},
      inspectStyledViews(target) {
        inspector = target;
        return () => {
          inspector = undefined;
        };
      },
    });
    const captures: { onTap: (point: { x: number; y: number }) => void; removed: boolean }[] = [];
    class FakeViewInspector {
      captureTap(onTap: (point: { x: number; y: number }) => void) {
        const capture = { onTap, removed: false };
        captures.push(capture);
        return { remove: () => void (capture.removed = true) };
      }
      async hitTest(_x: number, _y: number, candidates: unknown[]) {
        const native = {
          attached: true,
          frame: { x: 0, y: 0, width: 10, height: 10 },
          nativeClass: "UIView",
          hidden: false,
          alpha: 1,
          accessibility: { element: false, role: "none", secure: false },
        };
        return { candidate: candidates.indexOf(button), hit: native, target: native };
      }
    }
    const button = { hybrid: "button" };
    const getHybridClass = vi.spyOn(NitroModules, "getHybridClass").mockImplementation(((name: string) => {
      if (name === "flyck.ViewInspector") return FakeViewInspector;
      throw new Error(name);
    }) as never);
    const router = createRouter({ routeTree: createRootRoute({} as never) } as never) as unknown as AnyFlyck;
    const devtools = connectDevtools({
      windowId: "main",
      tree: createTree(),
      layout: { kind: "stack", outlet: "a" },
      router,
    });
    const socket = FakeSocket.last!;
    socket.open();
    inspector!.report({ id: "button", component: "Pressable", className: "p-4", native: {}, view: () => button });
    vi.advanceTimersByTime(120);
    // Nothing native is created, and nothing is reported, before the panel asks for a pick.
    expect(getHybridClass).not.toHaveBeenCalledWith("flyck.ViewInspector");
    expect(socket.snapshots().at(-1)?.tapInspection).toBeUndefined();
    const command = (body: object) =>
      socket.receive(JSON.stringify({ type: "command", windowId: "main", command: body }));
    command({ type: "inspectTap", active: true });
    vi.advanceTimersByTime(16);
    expect(socket.snapshots().at(-1)?.tapInspection).toEqual({ active: true });
    captures[0]!.onTap({ x: 5, y: 5 });
    await vi.advanceTimersByTimeAsync(16);
    expect(socket.snapshots().at(-1)?.tapInspection?.result?.target).toMatchObject({
      id: "button",
      component: "Pressable",
    });
    command({ type: "inspectTap", active: true });
    // A dropped bus ends a waiting pick, so the app does not keep losing taps nobody sees.
    socket.drop();
    expect(captures[1]!.removed).toBe(true);
    // After the client reconnects, a new pick works and dispose removes it.
    vi.advanceTimersByTime(2000);
    const next = FakeSocket.last!;
    expect(next).not.toBe(socket);
    next.open();
    next.receive(JSON.stringify({ type: "command", windowId: "main", command: { type: "inspectTap", active: true } }));
    expect(captures).toHaveLength(3);
    devtools.dispose();
    expect(captures[2]!.removed).toBe(true);
    getHybridClass.mockRestore();
  });

  it("does nothing when __DEV__ is false", () => {
    vi.stubGlobal("__DEV__", false);
    const devtools = connectDevtools({ windowId: "main", tree: createTree(), layout: { kind: "stack", outlet: "a" } });
    expect(FakeSocket.last).toBeUndefined();
    devtools.reportNative(undefined);
    devtools.dispose();
  });

  describe("commands from the panel", () => {
    /** A router with `/` and `/inbox`, whose `/inbox` records the source it was opened from. */
    async function connectedApp() {
      const sources: unknown[] = [];
      const root = createRootRoute({} as never);
      const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
      const inbox = createRoute({
        getParentRoute: () => root,
        path: "inbox",
        beforeLoad: ({ location }: { location: { state: { source?: unknown } } }) =>
          void sources.push(location.state.source),
      } as never);
      const router = createRouter({
        routeTree: root.addChildren([home, inbox]),
        linking: { prefixes: ["myapp://"] },
      } as never) as unknown as AnyFlyck;
      await firstLoadSettled(router);
      const relaunches: unknown[] = [];
      const devtools = connectDevtools({
        windowId: "main",
        tree: router.outlets,
        layout: { kind: "stack", outlet: "main" },
        router,
        relaunch: (options) => relaunches.push(options),
      });
      const socket = FakeSocket.last!;
      socket.open();
      const command = (body: object) =>
        socket.receive(JSON.stringify({ type: "command", windowId: "main", command: body }));
      return { router, devtools, socket, sources, relaunches, command };
    }
    const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

    it("routes live mock, replay and SQLite commands without returning private fields", async () => {
      const transport = vi.fn(async () => ({ ok: true, status: 200 }));
      vi.stubGlobal("fetch", transport);
      const { devtools, socket, command } = await connectedApp();
      const db = databaseFromClient(rawFixture(), "/private/development.db");
      const latest = () => socket.snapshots().at(-1)!;
      try {
        await db.exec("CREATE TABLE accounts (id INTEGER, access_token TEXT)");
        await db.run("INSERT INTO accounts VALUES (?, ?)", 7, "private-value");
        socket.receive(JSON.stringify({ type: "panels", connected: true }));
        const database = latest().database!.databases.find((entry) => entry.name === "development.db")!.id;
        command({ type: "database", action: "preview", database, table: "accounts", offset: 0 });
        await vi.waitFor(() => expect(latest().database?.preview?.rows).toEqual([[7, { redacted: "column" }]]));
        const url = "https://example.invalid/notes";
        command({
          type: "network",
          action: "mock",
          method: "GET",
          url,
          status: 201,
          contentType: "text/plain",
          body: "fixture-body",
        });
        expect(await (await fetch(url)).text()).toBe("fixture-body");
        expect(transport).not.toHaveBeenCalled();
        await vi.waitFor(() => expect(latest().network?.captures).toHaveLength(1));
        command({ type: "network", action: "replay", captureId: latest().network!.captures[0]!.id });
        await vi.waitFor(() => expect(latest().network?.replay?.state).toBe("done"));
        expect(transport).toHaveBeenCalledExactlyOnceWith(
          url,
          expect.objectContaining({ credentials: "omit", method: "GET" }),
        );
        expect(socket.sent.join("")).not.toMatch(/private-value|fixture-body|private\/development/);
      } finally {
        db.close();
        devtools.dispose();
      }
    });

    it("hands a Linking-panel URL sent as a notification to openUrl with that source", async () => {
      const { router, devtools, sources, command } = await connectedApp();
      command({ type: "openUrl", url: "myapp://inbox", source: "notification" });
      await firstLoadSettled(router);
      await pause(10);
      expect(router.state.location.pathname).toBe("/inbox");
      expect(sources).toEqual(["notification"]);
      devtools.dispose();
    });

    it("relaunches the app at a simulated cold-start URL", async () => {
      const { devtools, relaunches, command } = await connectedApp();
      command({ type: "relaunch", url: "myapp://inbox", restore: false });
      expect(relaunches).toEqual([{ windowId: "main", url: "myapp://inbox", restore: false }]);
      devtools.dispose();
    });

    it("reports each navigation to the Timeline, and toggles the overlay", async () => {
      const { router, devtools, socket, command } = await connectedApp();
      await router.navigate({ to: "/inbox" } as never);
      await pause(10);
      const events = socket.sent.map((data) => JSON.parse(data)).filter((message) => message.type === "event");
      expect(events.map((message) => message.event.to)).toEqual(["/inbox"]);
      command({ type: "overlay", visible: true });
      expect(overlayVisible()).toBe(true);
      setOverlayVisible(false);
      devtools.dispose();
    });

    it("reports the overlay's state in its snapshot, so a panel reads it back after a relaunch", async () => {
      const { devtools, socket, command } = await connectedApp();
      vi.useFakeTimers();
      const lastOverlay = () => socket.snapshots().at(-1)?.overlay;
      // A fresh runtime, as after a relaunch: the overlay is hidden, and the panel learns so.
      expect(lastOverlay()).toBe(false);
      command({ type: "overlay", visible: true });
      vi.advanceTimersByTime(16);
      expect(lastOverlay()).toBe(true);
      command({ type: "overlay", visible: false });
      vi.advanceTimersByTime(16);
      expect(lastOverlay()).toBe(false);
      devtools.dispose();
      setOverlayVisible(true);
      expect(lastOverlay()).toBe(false);
      setOverlayVisible(false);
    });

    it("drops a malformed command", async () => {
      const { router, devtools, socket, relaunches } = await connectedApp();
      socket.receive("not json");
      socket.receive(JSON.stringify({ type: "command", windowId: "main", command: { type: "relaunch" } }));
      socket.receive(JSON.stringify({ type: "command", windowId: "main", command: { type: "eval", code: "1" } }));
      await pause(10);
      expect(relaunches).toEqual([]);
      expect(router.state.location.pathname).toBe("/");
      devtools.dispose();
    });
  });
});
