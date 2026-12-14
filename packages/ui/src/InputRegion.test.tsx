import "../test/register";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";
import { renderedNativeViews } from "../test/stubs/nitro-ui-renderer";
import { InputRegion } from "./InputRegion";

function latest() {
  const view = renderedNativeViews.at(-1)!;
  expect(view.name).toBe("FlyckInputRegion");
  return view.props as {
    dragText?: string;
    shortcuts: unknown[];
    onShortcut?: (index: number) => void;
    onDropText?: (text: string) => void;
    onHoverChange?: (hovered: boolean) => void;
  };
}

it("updates bindings and callbacks, keeps children and ignores events after disable or unmount", () => {
  const first = vi.fn();
  const next = vi.fn();
  const draw = (handler: typeof first, key: string, disabled = false) => (
    <InputRegion
      dragText={key}
      shortcuts={[
        { key: "Enter", onPress: first },
        { key, shift: true, onPress: handler },
      ]}
      onDropText={handler}
      onHoverChange={handler}
      disabled={disabled}
    >
      child
    </InputRegion>
  );
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(draw(first, "A"));
  });
  const old = latest();
  expect(old.shortcuts).toEqual([{ key: "a", primary: true, shift: true, alt: false }]);
  const fire = () => {
    old.onShortcut!(0);
    old.onShortcut!(1);
    old.onDropText!("text");
    old.onHoverChange!(true);
  };
  act(() => tree.update(draw(next, "B")));
  expect(latest().dragText).toBe("B");
  expect(latest().shortcuts[0]).toMatchObject({ key: "b" });
  fire();
  expect(first).not.toHaveBeenCalled();
  expect(next.mock.calls).toEqual([[], ["text"], [true]]);
  act(() => tree.update(draw(next, "B", true)));
  expect(JSON.stringify(tree.toJSON())).toContain("child");
  expect(latest()).toMatchObject({
    dragText: undefined,
    shortcuts: [],
    onShortcut: undefined,
    onDropText: undefined,
    onHoverChange: undefined,
  });
  fire();
  act(() => tree.update(draw(next, "B")));
  act(() => tree.unmount());
  fire();
  expect(next).toHaveBeenCalledTimes(3);
});

it("keeps native bindings stable when only the handlers change", () => {
  const first = vi.fn();
  const next = vi.fn();
  const draw = (onPress: () => void) => <InputRegion shortcuts={[{ key: "7", primary: false, alt: true, onPress }]} />;
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(draw(first));
  });
  const before = latest();
  expect(before.shortcuts).toEqual([{ key: "7", primary: false, alt: true, shift: false }]);
  act(() => tree.update(draw(next)));
  expect(latest().shortcuts).toBe(before.shortcuts);
  expect(latest().onShortcut).toBe(before.onShortcut);
  before.onShortcut!(0);
  expect(next).toHaveBeenCalledOnce();
  expect(first).not.toHaveBeenCalled();
  act(() => tree.unmount());
});
