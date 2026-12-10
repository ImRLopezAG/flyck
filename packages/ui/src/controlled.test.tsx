import "../test/register";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { renderedNativeViews } from "../test/stubs/nitro-ui-renderer";
import { Pager, SegmentedControl, TextField } from "./index";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

/** Renders `element`, attaches `native` as its view, and fires its change event with `next`. */
async function reject(element: ReactElement, native: Record<string, unknown>, event: string, next: unknown) {
  renderedNativeViews.length = 0;
  renderToString(element);
  const props = renderedNativeViews.at(-1)!.props;
  (props.ref as (view: unknown) => void)(native);
  (props[event] as (value: unknown) => void)(next);
  await settle();
}

describe("controlled values", () => {
  it("writes the prop back when the app leaves it unchanged after a native change", async () => {
    const onChange = vi.fn();
    const segmented = { selectedIndex: 2 };
    await reject(
      <SegmentedControl segments={["a", "b", "c"]} selectedIndex={0} onChange={onChange} />,
      segmented,
      "onChange",
      2,
    );
    expect(onChange).toHaveBeenCalledWith(2);
    expect(segmented.selectedIndex).toBe(0);

    const pager = { index: 1 };
    await reject(<Pager index={0} />, pager, "onIndexChange", 1);
    expect(pager.index).toBe(0);

    const field = { value: "abc!" };
    await reject(<TextField value="abc" onChangeText={() => {}} />, field, "onChangeText", "abc!");
    expect(field.value).toBe("abc");
  });

  it("leaves the native view alone when the prop already shows the reported value", async () => {
    const segmented = { selectedIndex: 1 };
    await reject(<SegmentedControl segments={["a", "b"]} selectedIndex={1} />, segmented, "onChange", 1);
    expect(segmented).toEqual({ selectedIndex: 1 });
  });
});

describe("the app's ref", () => {
  it("still receives the native view of a SegmentedControl and a Pager", () => {
    for (const element of [
      (ref: { current: unknown }) => <SegmentedControl segments={["a"]} selectedIndex={0} {...({ ref } as object)} />,
      (ref: { current: unknown }) => <Pager index={0} {...({ ref } as object)} />,
    ]) {
      const ref = { current: null as unknown };
      renderedNativeViews.length = 0;
      renderToString(element(ref));
      const native = {};
      (renderedNativeViews.at(-1)!.props.ref as (view: unknown) => void)(native);
      expect(ref.current).toBe(native);
    }
  });
});
