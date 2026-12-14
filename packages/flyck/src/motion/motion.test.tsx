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
