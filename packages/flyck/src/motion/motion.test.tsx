import { NitroModules } from "nitro-core";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { act, create } from "react-test-renderer";
import { AnimationCurve, type ViewRef } from "nitro-ui-renderer";
import { configureAccessibility } from "../a11y/state";
import { Motion, animate, animateLayout, motionPresets, stagger } from "./index";

function accessibility(reduceMotion: boolean) {
  configureAccessibility({
    getState: () => ({ reduceMotion, screenReader: false, fontScale: 1, boldText: false }),
    addListener: () => ({ remove() {} }),
    moveFocus() {},
  });
}

function host() {
  const stop = vi.fn();
  const start = vi.fn();
  const capture = vi.fn((_duration: number, _curve: number, write: () => void) => {
    write();
    return { startAnimation: start, stopAnimation: stop };
  });
  const node = {
    opacity: 1,
    setTranslation: vi.fn(),
    setScale: vi.fn(),
    setBackgroundColor: vi.fn(),
    getFrameInWindow: () => ({ x: 20, y: 10, width: 100, height: 40 }),
    animate: capture,
    animateSpring: vi.fn(capture),
  };
  return { node, view: node as unknown as ViewRef, start, stop };
}

beforeEach(() => {
  vi.useFakeTimers();
  accessibility(false);
});
afterEach(() => {
  configureAccessibility(undefined);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("uses native timing, delay, color and cancellable spring transactions", () => {
  const { view, node, start, stop } = host();
  const cancel = animate(view, { backgroundColor: 0xff0000ff }, { delay: stagger(2), ease: "linear" });
  expect(node.animate).toHaveBeenCalledWith(0.2, AnimationCurve.Linear, expect.any(Function));
  expect(node.setBackgroundColor).toHaveBeenCalledWith(0xff0000ff);
  expect(start).toHaveBeenCalledWith(0.08);
  cancel();
  cancel();
  expect(stop).toHaveBeenCalledExactlyOnceWith(true);
  animateLayout(view, { x: 0, y: 0, width: 50, height: 20 }, { type: "spring" })();
  expect(node.setTranslation).toHaveBeenNthCalledWith(1, -45, -20, 0);
  expect(node.setScale).toHaveBeenNthCalledWith(1, 0.5, 0.5, 1);
  expect(node.animateSpring).toHaveBeenCalledWith(0.2, 0.85, expect.any(Function));
  expect(node.setScale).toHaveBeenLastCalledWith(1, 1, 1);
});

it("keeps streaming renders stable, interrupts exits, and releases on the deadline", () => {
  const { node, start, stop } = host();
  const done = vi.fn();
  const render = (present: boolean) => (
    <Motion.View {...motionPresets.fade} animate={{ opacity: 1 }} present={present} onExitComplete={done} />
  );
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(render(true), { createNodeMock: () => node });
  });
  act(() => tree.update(render(true)));
  expect(start).toHaveBeenCalledTimes(1);
  act(() => tree.update(render(false)));
  expect(stop).toHaveBeenCalledTimes(1);
  expect(tree.toJSON()).toMatchObject({ props: { isUserInteractionEnabled: false } });
  act(() => tree.update(render(true)));
  act(() => {
    vi.advanceTimersByTime(200);
  });
  expect(done).not.toHaveBeenCalled();
  act(() => tree.update(render(false)));
  act(() => {
    vi.advanceTimersByTime(140);
  });
  expect(tree.toJSON()).toBeNull();
  expect(done).toHaveBeenCalledTimes(1);
  act(() => tree.update(render(true)));
  act(() => tree.update(render(false)));
  act(() => tree.unmount());
  expect(vi.getTimerCount()).toBe(0);
  expect(stop).toHaveBeenCalledTimes(start.mock.calls.length);
});

it("snaps on a live reduced motion change and skips delayed exits", () => {
  const { node, start, stop } = host();
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(<Motion.View {...motionPresets.reveal} />, { createNodeMock: () => node });
  });
  act(() => accessibility(true));
  expect(stop).toHaveBeenCalledWith(true);
  act(() => tree.update(<Motion.View {...motionPresets.reveal} present={false} />));
  expect(tree.toJSON()).toBeNull();
  expect(start).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

it("drops an obsolete delayed native write and preserves immediate reduced press feedback", () => {
  const { node, view, stop } = host();
  let delayed!: () => void;
  node.animate.mockImplementationOnce((_duration, _ease, write) => {
    delayed = write;
    return { startAnimation: vi.fn(), stopAnimation: stop };
  });
  const cancel = animate(view, { opacity: 0 }, { delay: 0.4 });
  cancel();
  delayed();
  expect(node.opacity).toBe(1);
  accessibility(true);
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(<Motion.View animate={{ x: 12 }} pressedStyle={{ scale: 0.9, opacity: 0.8, duration: 0.2 }} />, {
      createNodeMock: () => node,
    });
  });
  expect(tree.toJSON()).toMatchObject({ props: { pressedStyle: { scale: undefined, opacity: 0.8, duration: 0 } } });
  expect(node.setTranslation).toHaveBeenCalledWith(12, 0, 0);
  act(() => tree.unmount());
});

it("crossfades two gradient layers with one native opacity change", () => {
  const { node, start } = host();
  const gradient = (active: boolean) => (
    <Motion.Gradient
      active={active}
      from={{ type: "linear-gradient", colors: ["#fff", "#000"] }}
      to={{ type: "linear-gradient", colors: ["#000", "#fff"] }}
    />
  );
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(gradient(false), { createNodeMock: () => node });
  });
  expect(node.opacity).toBe(0);
  act(() => tree.update(gradient(true)));
  expect(start).toHaveBeenCalledTimes(1);
  expect(node.opacity).toBe(1);
  act(() => tree.unmount());
});

it("waits for native spring completion and ignores cancelled or repeated callbacks", () => {
  const { node, start, stop } = host();
  const ends: Array<() => void> = [];
  node.animateSpring.mockImplementation((_duration, _curve, write) => {
    write();
    return { startAnimation: start, stopAnimation: stop, onEnd: (end: () => void) => ends.push(end) };
  });
  const done = vi.fn();
  const render = (present: boolean) => <Motion.View {...motionPresets.pop} present={present} onExitComplete={done} />;
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(render(true), { createNodeMock: () => node });
  });
  act(() => tree.update(render(false)));
  act(() => tree.update(render(true)));
  act(() => tree.update(render(false)));
  act(() => {
    vi.advanceTimersByTime(2000);
    ends[0]!();
  });
  expect(done).not.toHaveBeenCalled();
  act(() => {
    ends[1]!();
    ends[1]!();
  });
  expect(done).toHaveBeenCalledTimes(1);
  expect(tree.toJSON()).toBeNull();
  act(() => tree.unmount());
});

function snapshots() {
  const capture = vi.fn(() => true);
  const play = vi.fn();
  const cancel = vi.fn();
  const setSensitive = vi.fn();
  vi.spyOn(NitroModules, "getHybridClass").mockImplementation((name) => {
    if (name !== "flyck.SharedSnapshot") throw new Error(name);
    return class {
      equals = () => false;
      dispose() {}
      capture = capture;
      play = play;
      cancel = cancel;
      setSensitive = setSensitive;
    };
  });
  return { capture, play, cancel, setSensitive };
}

it("hands off a keyed replacement once and cancels on interruption", () => {
  const { capture, play, cancel } = snapshots();
  const source = host().node;
  const destination = host().node;
  const nodes = [source, destination];
  const render = (key: number, active = true) => (
    <Motion.View key={key} sharedId="cover" sharedActive={active} animate={{}} transition={{ duration: 0.3 }} />
  );
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(render(1), { createNodeMock: () => nodes.shift() });
  });
  act(() => tree.update(render(2)));
  act(() => tree.update(render(2)));
  expect(capture).toHaveBeenCalledExactlyOnceWith(source);
  expect(play).toHaveBeenCalledExactlyOnceWith(destination, 0.3);
  act(() => tree.update(render(2, false)));
  expect(cancel).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

it("drops unmatched snapshots before a later commit", async () => {
  const { play, cancel } = snapshots();
  const render = (id: string) => <Motion.View key={id} sharedId={id} animate={{}} />;
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(render("a"), { createNodeMock: () => host().node });
  });
  act(() => tree.update(render("b")));
  await Promise.resolve();
  expect(cancel).toHaveBeenCalledTimes(1);
  act(() => tree.update(render("a")));
  expect(play).not.toHaveBeenCalled();
  act(() => tree.unmount());
});

it("marks protected descendants and skips sensitive or reduced motion captures", () => {
  const { capture, setSensitive } = snapshots();
  const node = host().node;
  const render = (sensitive: boolean) => <Motion.View sharedId="secret" sensitive={sensitive} animate={{}} />;
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(render(true), { createNodeMock: () => node });
  });
  expect(setSensitive).toHaveBeenCalledWith(node, true);
  act(() => tree.unmount());
  accessibility(true);
  act(() => {
    tree = create(render(false), { createNodeMock: () => node });
  });
  act(() => tree.unmount());
  expect(capture).not.toHaveBeenCalled();
});

it("blocks capture when deactivation and sensitivity change together", () => {
  const { capture, setSensitive } = snapshots();
  const node = host().node;
  const render = (active: boolean) => (
    <Motion.View sharedId="account" sharedActive={active} sensitive={!active} animate={{}} />
  );
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(render(true), { createNodeMock: () => node });
  });
  act(() => tree.update(render(false)));
  expect(setSensitive).toHaveBeenCalledWith(node, true);
  expect(capture).not.toHaveBeenCalled();
  act(() => tree.unmount());
});

it("skips capture for screen readers and renders normally without a snapshot binding", () => {
  configureAccessibility({
    getState: () => ({ reduceMotion: false, screenReader: true, fontScale: 1, boldText: false }),
    addListener: () => ({ remove() {} }),
    moveFocus() {},
  });
  const { capture } = snapshots();
  let tree!: ReturnType<typeof create>;
  const render = (key: number) => <Motion.View key={key} sharedId="art" animate={{}} />;
  act(() => {
    tree = create(render(1), { createNodeMock: () => host().node });
  });
  act(() => tree.update(render(2)));
  expect(capture).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  act(() => accessibility(false));
  act(() => tree.update(render(3)));
  expect(tree.toJSON()).not.toBeNull();
  act(() => tree.unmount());
});
