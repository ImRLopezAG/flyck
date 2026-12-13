import "../../test/register";
import { createRequire } from "node:module";
import { act, createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { AnyFlyck } from "../router/createRouter";
import { installStartupObserver } from "../router/instrumentation";

const load = vi.hoisted(() => ({ settled: Promise.resolve() }));
vi.mock("./firstLoad", () => ({ firstLoadSettled: () => load.settled }));
vi.mock("../native/SlotOutlet", () => ({ SlotOutlet: () => null }));
vi.mock("../native/navigators", () => ({ createRenderNavigator: () => ({}) }));
vi.mock("../slots/slotRouter", () => ({ attachSlots: () => {} }));
vi.mock("../router/Matches", () => ({ Matches: () => null }));
vi.mock("../devtools/overlay", () => ({ DevtoolsOverlay: () => null }));
import { Root } from "./Root";
import { SplashOverlay } from "../splash/SplashOverlay";

// Use the same React reconciler as Nitro UI, with an inert host instead of device views.
const require = createRequire(import.meta.url);
const createReconciler = require(
  require.resolve("react-reconciler", {
    paths: [require.resolve("nitro-ui-renderer/package.json")],
  }),
);
const noop = () => {};
const hostContext = {};
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let priority = 32;
const renderer = createReconciler({
  supportsMutation: true,
  isPrimaryRenderer: true,
  getRootHostContext: () => hostContext,
  getChildHostContext: () => hostContext,
  createInstance: () => ({}),
  createTextInstance: () => ({}),
  appendInitialChild: noop,
  appendChild: noop,
  appendChildToContainer: noop,
  removeChild: noop,
  removeChildFromContainer: noop,
  insertBefore: noop,
  insertInContainerBefore: noop,
  clearContainer: noop,
  prepareForCommit: () => null,
  resetAfterCommit: noop,
  shouldSetTextContent: () => false,
  finalizeInitialChildren: () => false,
  getPublicInstance: (instance: unknown) => instance,
  commitUpdate: noop,
  commitTextUpdate: noop,
  detachDeletedInstance: noop,
  scheduleTimeout: setTimeout,
  cancelTimeout: clearTimeout,
  noTimeout: -1,
  getCurrentUpdatePriority: () => priority,
  setCurrentUpdatePriority: (next: number) => {
    priority = next;
  },
  resolveUpdatePriority: () => priority,
  maySuspendCommit: () => false,
  trackSchedulerEvent: noop,
  resolveEventType: () => null,
  resolveEventTimeStamp: () => -1,
  shouldAttemptEagerTransition: () => false,
  maySuspendCommitOnUpdate: () => false,
  maySuspendCommitInSyncRender: () => false,
  NotPendingTransition: null,
  resetFormInstance: noop,
});
let root: ReturnType<typeof renderer.createContainer>;
let resolveLoad: () => void;
const router = {} as AnyFlyck;
beforeEach(() => {
  vi.useFakeTimers();
  load.settled = new Promise<void>((resolve) => {
    resolveLoad = resolve;
  });
  root = renderer.createContainer(
    {},
    1,
    null,
    false,
    null,
    "",
    (error: unknown) => {
      throw error;
    },
    noop,
    noop,
    noop,
  );
});
afterEach(async () => {
  await act(async () => {
    renderer.updateContainer(null, root, null, noop);
  });
  installStartupObserver(undefined);
  vi.useRealTimers();
});
const mount = async (element: ReturnType<typeof createElement>) => {
  await act(async () => {
    renderer.updateContainer(element, root, null, noop);
  });
};
const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

it("waits for the first load without a splash, and marks only once", async () => {
  const mark = vi.fn();
  installStartupObserver(mark);
  await mount(createElement(Root, { getRouter: () => router }));
  expect(mark).not.toHaveBeenCalled();
  await act(async () => resolveLoad());
  expect(mark).toHaveBeenCalledExactlyOnceWith("firstDraw");
  await mount(createElement(Root, { getRouter: () => router }));
  expect(mark).toHaveBeenCalledOnce();
});

it("waits for both the first load and the splash's completed fade", async () => {
  const mark = vi.fn();
  installStartupObserver(mark);
  await mount(createElement(Root, { getRouter: () => router, splash: {} }));
  expect(mark).not.toHaveBeenCalled();
  await act(async () => resolveLoad());
  await advance(249);
  expect(mark).not.toHaveBeenCalled();
  await advance(1);
  expect(mark).toHaveBeenCalledExactlyOnceWith("firstDraw");
});

it("does not mark pending content when the splash cap expires first", async () => {
  const mark = vi.fn();
  installStartupObserver(mark);
  await mount(createElement(Root, { getRouter: () => router, splash: {} }));
  await advance(3250);
  expect(mark).not.toHaveBeenCalled();
  await act(async () => resolveLoad());
  expect(mark).toHaveBeenCalledExactlyOnceWith("firstDraw");
});

it("notifies onHidden once after the overlay has finished fading", async () => {
  const hidden = vi.fn();
  await mount(createElement(SplashOverlay, { router, splash: {}, onFirstFrame: noop, onHidden: hidden } as never));
  await act(async () => resolveLoad());
  await advance(249);
  expect(hidden).not.toHaveBeenCalled();
  await advance(1);
  expect(hidden).toHaveBeenCalledOnce();
  await advance(5000);
  expect(hidden).toHaveBeenCalledOnce();
});

it("reports the first load without a splash once, so the launch layer can stay until then", async () => {
  const firstLoad = vi.fn();
  await mount(createElement(Root, { getRouter: () => router, onFirstLoad: firstLoad }));
  expect(firstLoad).not.toHaveBeenCalled();
  await act(async () => resolveLoad());
  expect(firstLoad).toHaveBeenCalledOnce();
  await advance(5000);
  expect(firstLoad).toHaveBeenCalledOnce();
});

it("lets the launch layer go after the static splash cap when the first load hangs", async () => {
  const firstLoad = vi.fn();
  await mount(createElement(Root, { getRouter: () => router, onFirstLoad: firstLoad }));
  await advance(2999);
  expect(firstLoad).not.toHaveBeenCalled();
  await advance(1);
  expect(firstLoad).toHaveBeenCalledOnce();
  await act(async () => resolveLoad());
  expect(firstLoad).toHaveBeenCalledOnce();
});

// perf — begin
it("profiles the root's JS commits only in development and while observed", async () => {
  const { observePerf, resetPerf } = await import("../kit/perf");
  const samples: { kind: string; label?: string; phase?: string }[] = [];
  try {
    await mount(createElement(Root, { getRouter: () => router }));
    vi.stubGlobal("__DEV__", true);
    const stop = observePerf((sample) => samples.push(sample));
    await mount(createElement(Root, { getRouter: () => router, reduceMotion: true }));
    await act(async () => resolveLoad());
    expect(samples.filter((sample) => sample.kind === "render").length).toBeGreaterThan(0);
    expect(samples.find((sample) => sample.kind === "render")).toMatchObject({ label: "root", source: "js" });
    expect(samples.map((sample) => sample.kind)).toContain("startup");
    stop();
    const count = samples.length;
    await mount(createElement(Root, { getRouter: () => router, reduceMotion: false }));
    expect(samples).toHaveLength(count);
  } finally {
    vi.unstubAllGlobals();
    resetPerf();
  }
});
// perf — end
