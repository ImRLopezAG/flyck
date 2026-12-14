import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";
import {
  GestureRecognizerState as State,
  renderedPans,
  renderedTaps,
  resizeRoot,
} from "../test/stubs/nitro-ui-renderer";
import { Launcher } from "./Launcher";
import { overlayVisible, setOverlayVisible } from "./overlayState";
const storage = vi.hoisted(() => ({ getItem: vi.fn(), setItem: vi.fn() }));
vi.mock("flyck/kit", () => ({ loadHybrid: () => storage }));
it("previews a tab, cancels, hides, restores on remount and undocks with a drag", async () => {
  let tree!: ReactTestRenderer;
  const mount = async () =>
    act(async () => {
      tree = create(<Launcher windowId="main" reduceMotion />);
    });
  const layout = () => tree.root.findAllByType("view" as never)[0]!.props.layout;
  const move = async (state: State, x: number, y = 0) =>
    act(async () => {
      const pan = renderedPans.at(-1)!;
      pan.translationValue = { x, y };
      pan.state = state;
      pan.onPan!(pan, {});
    });
  await mount();
  try {
    expect(layout().left).toBe(352);
    await move(State.Began, 17);
    expect(JSON.stringify(tree.toJSON())).toContain("‹");
    await move(State.Cancelled, 17);
    expect(JSON.stringify(tree.toJSON())).not.toContain("‹");
    expect(storage.setItem).not.toHaveBeenCalled();
    await move(State.Began, 17);
    await move(State.Ended, 18);
    expect(overlayVisible()).toBe(false);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    storage.getItem.mockReturnValue(storage.setItem.mock.calls[0]![1]);
    await act(async () => tree.unmount());
    await mount();
    expect(JSON.stringify(tree.toJSON())).toContain("‹");
    await act(async () => resizeRoot({ width: 800, height: 400 }));
    expect(layout().left).toBe(752);
    await move(State.Began, -30);
    await move(State.Changed, -100);
    await move(State.Ended, -160);
    expect(layout().left).toBe(592);
    expect(JSON.stringify(tree.toJSON())).not.toContain("‹");
    await move(State.Began, 178);
    await move(State.Ended, 178);
    await act(async () => renderedTaps.at(-1)!.onTap!());
    expect(overlayVisible()).toBe(true);
  } finally {
    await act(async () => tree.unmount());
    setOverlayVisible(false);
  }
});

it.each([true, false])("settles a flick once with reduced motion set to %s", async (reduceMotion) => {
  storage.getItem.mockReset();
  storage.setItem.mockClear();
  let tree!: ReactTestRenderer;
  const frame = vi.fn();
  vi.stubGlobal("requestAnimationFrame", frame);
  const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
  try {
    await act(async () => {
      tree = create(<Launcher windowId="second" reduceMotion={reduceMotion} />);
    });
    const pan = renderedPans.at(-1)!;
    pan.velocity = () => ({ x: -1000, y: 0 });
    await act(async () => {
      pan.translationValue = { x: -100, y: 0 };
      pan.state = State.Began;
      pan.onPan!(pan, {});
      pan.state = State.Ended;
      pan.onPan!(pan, {});
    });
    if (reduceMotion) expect(frame).not.toHaveBeenCalled();
    else {
      expect(storage.setItem).not.toHaveBeenCalled();
      clock.mockReturnValue(1220);
      await act(async () => frame.mock.calls[0]![0]());
    }
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    const [key, raw] = storage.setItem.mock.calls[0]!;
    expect(key).toBe("flyck.devtools.launcher.v1.second");
    expect(JSON.parse(raw).x * 352).toBeCloseTo(reduceMotion ? 252 : 162);
  } finally {
    clock.mockRestore();
    vi.unstubAllGlobals();
    await act(async () => tree.unmount());
  }
});
