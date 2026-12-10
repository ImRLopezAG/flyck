import "../test/register";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { renderedNativeViews } from "../test/stubs/nitro-ui-renderer";
import { Slider, SwipeActions, Switch } from "./index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
});

/** The props of the last two renders of the native view named `name`. */
function twoRenders(name: string) {
  const views = renderedNativeViews.filter((view) => view.name === name);
  return [views.at(-2)!.props, views.at(-1)!.props] as const;
}

describe("props the renderer compares by identity", () => {
  it("control callbacks stay the same across renders and call the latest handler", () => {
    renderedNativeViews.length = 0;
    const first = vi.fn();
    const second = vi.fn();
    act(() => {
      renderer = create(<Switch value onChange={first} />);
    });
    act(() => renderer!.update(<Switch value onChange={second} />));
    const [before, after] = twoRenders("FlyckSwitch");
    expect(after.onChange).toBe(before.onChange);
    (after.onChange as (value: boolean) => void)(false);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(false);

    act(() => {
      renderer = create(<Slider value={0.5} onChange={() => {}} />);
    });
    act(() => renderer!.update(<Slider value={0.5} onChange={() => {}} />));
    const [slid, slidAgain] = twoRenders("FlyckSlider");
    expect(slidAgain.onChange).toBe(slid.onChange);
  });

  it("SwipeActions keeps its action arrays when an inline array has the same contents", () => {
    renderedNativeViews.length = 0;
    const draw = () => <SwipeActions trailing={[{ title: "Delete", destructive: true, onPress: () => {} }]} />;
    act(() => {
      renderer = create(draw());
    });
    act(() => renderer!.update(draw()));
    const [before, after] = twoRenders("FlyckSwipeActions");
    expect(after.trailing).toBe(before.trailing);
    expect(after.onAction).toBe(before.onAction);
  });
});
