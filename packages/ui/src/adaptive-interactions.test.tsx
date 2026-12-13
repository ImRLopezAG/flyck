import { createContext, useContext } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";
import { GestureRecognizerState as State } from "nitro-ui-renderer";
import { AdaptivePanes, useAdaptiveLayout } from "./AdaptivePanes";
import { SnapView } from "./SnapView";

const accessibility = { reduceMotion: false, screenReader: false, fontScale: 1 };
vi.mock("flyck/kit", () => ({ useAccessibility: () => accessibility }));
type Size = { width: number; height: number };
function windowRoot(width: number, height: number) {
  const listeners = new Set<(size: Size) => void>();
  return {
    view: { getFrame: () => ({ width, height }) },
    listeners,
    addOnSizeChangedListener(fn: (size: Size) => void) {
      listeners.add(fn);
      return { remove: () => listeners.delete(fn) };
    },
    resize(w: number, h: number) {
      width = w;
      height = h;
      for (const fn of listeners) fn({ width, height });
    },
  };
}
const Root = createContext(windowRoot(900, 700));
vi.mock("nitro-ui-renderer", async (load) => ({
  ...(await load<typeof import("nitro-ui-renderer")>()),
  useRootContext: () => useContext(Root),
}));

it("tracks each root independently through rotation and split resize, restoring only displaced focus", () => {
  const first = windowRoot(900, 700);
  const focus = vi.fn(() => true);
  const targets = { primary: { current: { focus } } };
  function Content() {
    const layout = useAdaptiveLayout();
    return (
      <AdaptivePanes
        primary={layout.landscape ? "wide" : "tall"}
        detail="second"
        active="primary"
        focused="detail"
        focusTargets={targets}
      />
    );
  }
  const second = windowRoot(380, 700);
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <>
        <Root value={first}>
          <Content />
        </Root>
        <Root value={second}>
          <Content />
        </Root>
      </>,
    );
  });
  expect(JSON.stringify(tree.toJSON())).toContain("wide");
  expect(focus).not.toHaveBeenCalled();
  act(() => first.resize(500, 900));
  expect(JSON.stringify(tree.toJSON())).not.toContain("second");
  expect(focus).toHaveBeenCalledTimes(1);
  act(() => second.resize(800, 450));
  expect(JSON.stringify(tree.toJSON())).toContain("second");
  accessibility.fontScale = 1.5;
  act(() => second.resize(801, 450));
  expect(JSON.stringify(tree.toJSON())).not.toContain("second");
  accessibility.fontScale = 1;
  act(() => tree.unmount());
  expect(first.listeners.size + second.listeners.size).toBe(0);
});

it("interrupts a spring for a drag, cancels without committing, and settles immediately under reduced motion", () => {
  const stopAnimation = vi.fn();
  let parentX = 0;
  const view = {
    parent: { getFrameInWindow: () => ({ x: parentX }) },
    getFrame: () => ({ x: 30 }),
    translation: { x: 0 },
    getFrameInWindow: () => ({ x: parentX + 30 + view.translation.x }),
    setTranslation(x: number) {
      this.translation.x = x;
    },
    animateSpring: vi.fn(() => ({ startAnimation: vi.fn(), stopAnimation })),
  };
  const change = vi.fn();
  const render = (open: boolean) => <SnapView open={open} distance={100} onOpenChange={change} />;
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(render(false), { createNodeMock: () => view });
  });
  act(() => tree.update(render(true)));
  const pan = tree.root.find((node) => node.props.gestureRecognizers?.length === 1);
  const gesture = pan.props.gestureRecognizers[0];
  gesture.velocity = () => ({ x: -500, y: 0 });
  gesture.dispose = vi.fn();
  function send(state: State, x: number) {
    gesture.state = state;
    gesture.translationValue = { x, y: 0 };
    gesture.onPan(gesture, view);
  }
  // The parent moved during the spring. The visible position differs from the model.
  parentX = 80;
  view.translation.x = 100;
  view.getFrameInWindow = () => ({ x: parentX + 30 + 15 });
  send(State.Began, 20);
  expect(view.translation.x).toBe(35);
  expect(stopAnimation).toHaveBeenCalledWith(true);
  send(State.Cancelled, 0);
  expect(change).not.toHaveBeenCalled();
  accessibility.reduceMotion = true;
  act(() => tree.update(render(true)));
  expect(view.translation.x).toBe(100);
  const count = view.animateSpring.mock.calls.length;
  send(State.Began, -10);
  send(State.Ended, -15);
  expect(change).toHaveBeenCalledWith(false);
  act(() => tree.update(render(false)));
  expect(view.translation.x).toBe(0);
  expect(view.animateSpring).toHaveBeenCalledTimes(count);
  accessibility.screenReader = true;
  act(() => tree.update(render(false)));
  expect(tree.root.findAll((node) => node.props.gestureRecognizers?.length === 1)).toHaveLength(0);
  act(() => tree.unmount());
  accessibility.screenReader = accessibility.reduceMotion = false;
  expect(gesture.dispose).toHaveBeenCalledOnce();
});
