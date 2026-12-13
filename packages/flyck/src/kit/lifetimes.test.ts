import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { OutletEntry, OutletTreeSnapshot } from "../history/outletHistory";
import type { NativeState } from "../native/reconciler";
import { Lifetime } from "./lifetime";
import {
  LIFETIME_GRACE_MS,
  LIFETIME_MAX_WATCHED,
  connectNativeLifetimes,
  lifetimesActive,
  observeLifetimes,
  watchMount,
  watchNativeViewRelease,
  watchRelease,
  type LifetimeReport,
} from "./lifetimes";

/**
 * A garbage collector the test drives: `collect` makes a target unreachable through its weak
 * references and, unless told otherwise, runs the finalizers registered for it.
 */
function fakeGc() {
  const collected = new WeakSet<object>();
  const registries = new Set<FakeRegistry>();
  class FakeWeakRef<T extends object> {
    readonly #target: T;
    constructor(target: T) {
      this.#target = target;
    }
    deref() {
      return collected.has(this.#target) ? undefined : this.#target;
    }
  }
  class FakeRegistry {
    readonly entries: { target: object; held: unknown; token: object | undefined }[] = [];
    constructor(readonly cleanup: (held: unknown) => void) {
      registries.add(this);
    }
    register(target: object, held: unknown, token?: object) {
      this.entries.push({ target, held, token });
    }
    unregister(token: object) {
      const before = this.entries.length;
      for (let index = this.entries.length - 1; index >= 0; index--)
        if (this.entries[index]!.token === token) this.entries.splice(index, 1);
      return this.entries.length !== before;
    }
  }
  const registered = () => [...registries].reduce((total, registry) => total + registry.entries.length, 0);
  return {
    install(options: { weakRef?: boolean; finalizers?: boolean } = {}) {
      vi.stubGlobal("WeakRef", options.weakRef === false ? undefined : FakeWeakRef);
      vi.stubGlobal("FinalizationRegistry", options.finalizers === false ? undefined : FakeRegistry);
    },
    collect(target: object, options: { finalize?: boolean } = {}) {
      collected.add(target);
      if (options.finalize === false) return;
      for (const registry of registries) {
        const due = registry.entries.filter((entry) => entry.target === target);
        registry.entries.splice(
          0,
          registry.entries.length,
          ...registry.entries.filter((entry) => !due.includes(entry)),
        );
        for (const entry of due) registry.cleanup(entry.held);
      }
    },
    registered,
  };
}

let gc: ReturnType<typeof fakeGc>;
const stops: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("__DEV__", true);
  gc = fakeGc();
  gc.install();
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function observe() {
  const reports: LifetimeReport[] = [];
  const stop = observeLifetimes((report) => reports.push(report));
  stops.push(stop);
  return { reports, stop };
}

describe("lifetime observation", () => {
  it("is dormant without observers: nothing is tracked or scheduled", () => {
    expect(lifetimesActive()).toBe(false);
    const screen = {};
    watchRelease("screen", screen, "/notes");
    expect(vi.getTimerCount()).toBe(0);
    expect(gc.registered()).toBe(0);
    // Observing later does not resurrect what ended before.
    const { reports } = observe();
    gc.collect(screen);
    vi.advanceTimersByTime(LIFETIME_GRACE_MS);
    expect(reports).toEqual([]);
  });

  it("does nothing in release builds", () => {
    vi.stubGlobal("__DEV__", false);
    const { reports } = observe();
    expect(lifetimesActive()).toBe(false);
    watchRelease("screen", {}, "/notes");
    vi.advanceTimersByTime(LIFETIME_GRACE_MS);
    expect(reports).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reports a release the finalizer proves, with a sanitized route id", () => {
    const { reports } = observe();
    const screen = {};
    watchRelease("screen", screen, "/notes/12345/edit");
    vi.advanceTimersByTime(1500);
    gc.collect(screen);
    expect(reports).toEqual([
      expect.objectContaining({
        kind: "released",
        subject: "screen",
        certainty: "proof",
        evidence: "finalizer",
        routeId: "/notes/(id)/edit",
        afterMs: 1500,
      }),
    ]);
    // The grace check is cancelled once the release is proven.
    expect(vi.getTimerCount()).toBe(0);
  });

  it("accepts a cleared weak reference as proof when the finalizer has not run yet", () => {
    const { reports } = observe();
    const screen = {};
    watchRelease("screen", screen);
    gc.collect(screen, { finalize: false });
    vi.advanceTimersByTime(LIFETIME_GRACE_MS);
    expect(reports).toEqual([
      expect.objectContaining({
        kind: "released",
        certainty: "proof",
        evidence: "weakRef",
        afterMs: LIFETIME_GRACE_MS,
      }),
    ]);
    expect(gc.registered()).toBe(0);
  });

  it("reports a target still reachable after the grace period as a suspect, then its later release", () => {
    const { reports } = observe();
    const screen = {};
    watchRelease("screen", screen, "/feed");
    vi.advanceTimersByTime(LIFETIME_GRACE_MS - 1);
    expect(reports).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(reports).toEqual([
      expect.objectContaining({
        kind: "retained",
        subject: "screen",
        certainty: "suspect",
        evidence: "weakRef",
        routeId: "/feed",
        afterMs: LIFETIME_GRACE_MS,
      }),
    ]);
    vi.advanceTimersByTime(4000);
    gc.collect(screen);
    expect(reports[1]).toEqual(
      expect.objectContaining({ kind: "released", evidence: "finalizer", afterMs: LIFETIME_GRACE_MS + 4000 }),
    );
    expect(reports).toHaveLength(2);
  });

  it("forgets a target that mounts again, as a StrictMode remount does", () => {
    const { reports } = observe();
    const screen = {};
    watchRelease("screen", screen);
    watchMount(screen);
    expect(vi.getTimerCount()).toBe(0);
    expect(gc.registered()).toBe(0);
    vi.advanceTimersByTime(LIFETIME_GRACE_MS);
    expect(reports).toEqual([]);
    // Ending twice keeps one watch.
    watchRelease("screen", screen);
    watchRelease("screen", screen);
    expect(gc.registered()).toBe(1);
    vi.advanceTimersByTime(LIFETIME_GRACE_MS);
    expect(reports).toHaveLength(1);
  });

  it("says once when the runtime has no weak references, instead of guessing", () => {
    gc.install({ weakRef: false, finalizers: false });
    const { reports } = observe();
    watchRelease("screen", {});
    watchRelease("screen", {});
    expect(reports).toEqual([expect.objectContaining({ kind: "untracked", subject: "screen", reason: "noWeakRefs" })]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("falls back to the grace check when the runtime has weak references but no finalizers", () => {
    gc.install({ finalizers: false });
    const { reports } = observe();
    const kept = {};
    const dropped = {};
    watchRelease("screen", kept);
    watchRelease("screen", dropped);
    gc.collect(dropped);
    vi.advanceTimersByTime(LIFETIME_GRACE_MS);
    expect(reports.map((report) => report.kind).sort()).toEqual(["released", "retained"]);
    // Without a finalizer a retained target cannot report its release; it is let go.
    expect(vi.getTimerCount()).toBe(0);
    // ...so it does not hold a place that newer targets need.
    for (let index = 0; index < LIFETIME_MAX_WATCHED; index++) watchRelease("screen", {});
    expect(reports.some((report) => report.kind === "untracked")).toBe(false);
  });

  it("bounds what it watches and says so once", () => {
    const { reports } = observe();
    const targets = Array.from({ length: LIFETIME_MAX_WATCHED + 5 }, () => ({}));
    for (const target of targets) watchRelease("screen", target);
    expect(gc.registered()).toBe(LIFETIME_MAX_WATCHED);
    expect(vi.getTimerCount()).toBe(LIFETIME_MAX_WATCHED);
    expect(reports).toEqual([expect.objectContaining({ kind: "untracked", reason: "overCapacity" })]);
  });

  it("releases every watch, timer and registration when the last observer stops", () => {
    const first = observe();
    const second = observe();
    const screen = {};
    watchRelease("screen", screen);
    first.stop();
    expect(lifetimesActive()).toBe(true);
    expect(gc.registered()).toBe(1);
    second.stop();
    expect(lifetimesActive()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(gc.registered()).toBe(0);
    gc.collect(screen);
    second.stop();
    expect(first.reports).toEqual([]);
    expect(second.reports).toEqual([]);
  });

  it("keeps reporting to other observers when one throws", () => {
    stops.push(
      observeLifetimes(() => {
        throw new Error("observer bug");
      }),
    );
    const { reports } = observe();
    const screen = {};
    watchRelease("screen", screen);
    gc.collect(screen);
    expect(reports).toHaveLength(1);
  });
});

describe("Lifetime scopes", () => {
  it("reports what a scope still held when it was disposed, then whether it was released", () => {
    const { reports } = observe();
    const scope = new Lifetime();
    scope.listen(() => () => {});
    scope.timeout(() => {}, 60_000);
    const done = scope.own(() => {});
    done();
    expect(scope.dispose()).toEqual({ timer: 1, listener: 1, work: 0 });
    expect(reports).toEqual([
      expect.objectContaining({
        kind: "teardown",
        subject: "scope",
        held: { timer: 1, listener: 1, work: 0 },
        failedCleanups: 0,
      }),
    ]);
    gc.collect(scope);
    expect(reports[1]).toEqual(expect.objectContaining({ kind: "released", subject: "scope", evidence: "finalizer" }));
  });

  it("counts failed cleanups and still throws them", () => {
    const { reports } = observe();
    const scope = new Lifetime();
    scope.listen(() => () => {
      throw new Error("cleanup bug");
    });
    expect(() => scope.dispose()).toThrow(AggregateError);
    expect(reports[0]).toEqual(expect.objectContaining({ kind: "teardown", failedCleanups: 1 }));
    vi.advanceTimersByTime(LIFETIME_GRACE_MS);
    expect(reports[1]).toEqual(expect.objectContaining({ kind: "retained", subject: "scope" }));
  });

  it("reports nothing for a scope that released everything before disposal", () => {
    const { reports } = observe();
    const scope = new Lifetime();
    const stop = scope.listen(() => () => {});
    stop();
    scope.dispose();
    gc.collect(scope);
    expect(reports).toEqual([expect.objectContaining({ kind: "released", subject: "scope" })]);
  });
});

/** An outlet tree the test edits directly, with one stack. */
function fakeTree() {
  let entries: OutletEntry[] = [];
  const listeners = new Set<() => void>();
  const entry = (nativeKey: string, routeId: string): OutletEntry => ({
    nativeKey,
    href: routeId,
    state: {} as never,
    status: "committed",
    matches: [{ routeId: "__root__" }, { routeId }],
  });
  return {
    snapshot: (): OutletTreeSnapshot => ({ focused: "main", outlets: { main: entries } }),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next: [string, string][]) {
      entries = next.map(([key, routeId]) => entry(key, routeId));
      for (const listener of listeners) listener();
    },
    listeners: () => listeners.size,
  };
}
const native = (...keys: string[]): NativeState => ({
  key: "stack",
  index: keys.length - 1,
  routes: keys.map((key) => ({ name: "Screen", key: `r-${key}`, params: { __flyckKey: key } })),
});

describe("native screens", () => {
  it("stays detached from the tree until observed, and detaches again on stop", () => {
    const tree = fakeTree();
    const connection = connectNativeLifetimes(tree);
    stops.push(() => connection.dispose());
    expect(tree.listeners()).toBe(0);
    const { stop } = observe();
    expect(tree.listeners()).toBe(1);
    stop();
    expect(tree.listeners()).toBe(0);
  });

  it("proves release when native drops a screen the router removed", () => {
    const tree = fakeTree();
    const connection = connectNativeLifetimes(tree);
    stops.push(() => connection.dispose());
    const { reports } = observe();
    tree.set([
      ["a", "/"],
      ["b", "/notes/$id"],
    ]);
    connection.report(native("a", "b"));
    tree.set([["a", "/"]]);
    vi.advanceTimersByTime(200);
    connection.report(native("a"));
    expect(reports).toEqual([
      expect.objectContaining({
        kind: "released",
        subject: "nativeScreen",
        certainty: "proof",
        evidence: "nativeState",
        routeId: "/notes/$id",
        afterMs: 200,
      }),
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("suspects a native screen that outlives its removal, then reports when native drops it", () => {
    const tree = fakeTree();
    const connection = connectNativeLifetimes(tree);
    stops.push(() => connection.dispose());
    const { reports } = observe();
    tree.set([
      ["a", "/"],
      ["b", "/settings"],
    ]);
    connection.report(native("a", "b"));
    tree.set([["a", "/"]]);
    vi.advanceTimersByTime(LIFETIME_GRACE_MS);
    expect(reports).toEqual([
      expect.objectContaining({
        kind: "retained",
        subject: "nativeScreen",
        certainty: "suspect",
        routeId: "/settings",
      }),
    ]);
    connection.report(native("a"));
    expect(reports[1]).toEqual(expect.objectContaining({ kind: "released", subject: "nativeScreen" }));
  });

  it("ignores a screen the router shows again and keys the router never showed", () => {
    const tree = fakeTree();
    const connection = connectNativeLifetimes(tree);
    stops.push(() => connection.dispose());
    const { reports } = observe();
    tree.set([
      ["a", "/"],
      ["b", "/settings"],
    ]);
    connection.report(native("a", "b", "native-only"));
    tree.set([["a", "/"]]);
    tree.set([
      ["a", "/"],
      ["b", "/settings"],
    ]);
    vi.advanceTimersByTime(LIFETIME_GRACE_MS);
    expect(reports).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reports nothing for a screen native removed before the router did, as on a back swipe", () => {
    const tree = fakeTree();
    const connection = connectNativeLifetimes(tree);
    stops.push(() => connection.dispose());
    const { reports } = observe();
    tree.set([
      ["a", "/"],
      ["b", "/settings"],
    ]);
    connection.report(native("a", "b"));
    connection.report(native("a"));
    tree.set([["a", "/"]]);
    vi.advanceTimersByTime(LIFETIME_GRACE_MS);
    expect(reports).toEqual([]);
  });

  it("cancels pending checks when the container goes away", () => {
    const tree = fakeTree();
    const connection = connectNativeLifetimes(tree);
    const { reports } = observe();
    tree.set([
      ["a", "/"],
      ["b", "/settings"],
    ]);
    connection.report(native("a", "b"));
    tree.set([["a", "/"]]);
    connection.dispose();
    expect(tree.listeners()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(LIFETIME_GRACE_MS);
    expect(reports).toEqual([]);
  });
});

const probe = vi.hoisted(() => vi.fn());
vi.mock("../native/hybrid", () => ({ loadHybrid: () => ({ probe }) }));

it("checks platform weak handles separately from container state and cancels pending checks", () => {
  const view = {} as Parameters<typeof watchNativeViewRelease>[0];
  watchNativeViewRelease(view);
  expect(probe).not.toHaveBeenCalled();
  const { reports, stop } = observe();
  probe.mockReturnValueOnce({ alive: () => true }).mockReturnValueOnce({ alive: () => false });
  watchNativeViewRelease(view);
  watchNativeViewRelease(view);
  vi.advanceTimersByTime(LIFETIME_GRACE_MS);
  expect(reports).toMatchObject([
    { subject: "nativeView", kind: "retained", certainty: "suspect", evidence: "nativeWeakRef" },
    { subject: "nativeView", kind: "released", certainty: "proof", evidence: "nativeWeakRef" },
  ]);
  watchNativeViewRelease(view);
  expect(reports[2]).toMatchObject({ kind: "untracked", reason: "noNativeProbe" });
  const alive = vi.fn();
  probe.mockReturnValueOnce({ alive });
  watchNativeViewRelease(view);
  stop();
  vi.advanceTimersByTime(LIFETIME_GRACE_MS);
  expect(alive).not.toHaveBeenCalled();
});
