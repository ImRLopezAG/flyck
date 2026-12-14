/** @jsxRuntime classic */
/** @jsx react.createElement */
import { motionHosts } from "./motion";
import { expect, mock, test } from "bun:test";
import { createRequire } from "node:module";

const fromUI = createRequire(new URL("../../packages/ui/package.json", import.meta.url));
const react = fromUI("react");
const jsx = fromUI("react/jsx-runtime");
const dev = fromUI("react/jsx-dev-runtime");
const { act, create } = fromUI("react-test-renderer");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react", () => react);
mock.module("react/jsx-runtime", () => jsx);
mock.module("react/jsx-dev-runtime", () => dev);
mock.module("flyck/motion", () => motionHosts(react.createElement, "view"));
mock.module("flyck/kit", () => ({
  AccessibleView: "accessible",
  useScaledFontSize: () => (size) => size,
  useAccessibility: () => ({ screenReader: true, reduceMotion: true }),
}));
mock.module("nitro-ui-renderer", () => ({
  View: "view",
  TapGestureRecognizer: class {},
  useSafeAreaInsets: () => ({}),
  ScrollViewContent: "content",
  useKeyboardInset: () => 0,
  Text: "text",
  useColorScheme: () => "light",
}));
mock.module("@flyck/ui", () => ({
  ListItem: ({ field, ...props }) => <row {...props}>{field}</row>,
  ProgressView: "spinner",
  Pager: "pager",
  Slider: "slider",
  ScrollView: "scroll",
  BottomSheet: "sheet",
  Icon: "icon",
  TextField: "input",
  useAdaptiveLayout: () => ({ width: 390, height: 800 }),
}));
mock.module("../native/layout", () => ({ ButtonFace: "face", InputFrame: "frame", Stack: "stack", Row: "line" }));

mock.module("flyck", () => ({ usePreventRemove: () => {} }));
const { Carousel } = await import("../native/carousel");
const { Chart, chartBars } = await import("../native/chart");
const { Combobox } = await import("../native/combobox");
const { Resizable } = await import("../native/resizable");

function render(node) {
  let tree;
  act(() => {
    tree = create(node);
  });
  return tree;
}
test("carousel buttons follow native swipes and stop at the last slide", () => {
  const changed = mock();
  const tree = render(
    <Carousel onIndexChange={changed}>
      <page />
      <page />
      <page />
    </Carousel>,
  );
  const buttons = () => tree.root.findAllByType("row");
  expect(buttons()[0].props.onPress).toBeUndefined();
  act(() => tree.root.findByType("pager").props.onIndexChange(1));
  act(() => buttons()[1].props.onPress());
  expect(changed.mock.calls).toEqual([[1], [2]]);
  expect(buttons()[1].props.onPress).toBeUndefined();
  act(() => tree.unmount());
});
test("scrubbing preserves all observations even when chart buckets discard small values", () => {
  const data = Array.from({ length: 97 }, (_, i) => ({ label: "Day " + i, value: i === 1 ? -15 : i }));
  expect(chartBars(data).bars[0]).toBe(-15);
  expect(chartBars(data).bars.length).toBeLessThanOrEqual(48);
  expect(() => chartBars([{ label: "Missing", value: NaN }])).toThrow(RangeError);
  const change = mock();
  const tree = render(<Chart label="Units" data={data} onPointChange={change} />);
  act(() => tree.root.findByType("slider").props.onChange(2));
  expect(change).toHaveBeenCalledWith(data[2], 2);
  act(() => tree.root.findByType("row").props.onPress());
  expect(tree.root.findByType("scroll").props.isNestedScrollingEnabled).toBe(true);
  expect(tree.root.findAllByType("text").some((node) => node.children[0] === "Units: Day 2")).toBe(true);
  expect(tree.root.findAllByType("text").some((node) => node.children[0] === "Units: Day 48")).toBe(false);
  act(() =>
    tree.root
      .findAllByType("row")
      .find((node) => node.props.accessibilityLabel === "Next page")
      .props.onPress(),
  );
  expect(change).toHaveBeenLastCalledWith(data[48], 48);
  act(() => tree.unmount());
});
test("search matches keywords, skips disabled results and respects a controlled selection", () => {
  const choose = mock();
  const items = [
    { label: "Rome", value: "r", disabled: true, group: "Italy" },
    { label: "Milan", value: "m", keywords: ["Italy"] },
    { label: "Oslo", value: "o" },
  ];
  const tree = render(<Combobox items={items} value="o" label="City" onValueChange={choose} />);
  act(() => tree.root.findByType("row").props.onPress());
  const field = () => tree.root.findByType("input").props;
  act(() => field().onChangeText("ITALY"));
  expect(tree.root.findAllByType("row")).toHaveLength(4);
  act(() => field().onSubmit("italy"));
  expect(choose).toHaveBeenCalledWith("m");
  expect(tree.root.findAllByType("sheet")).toHaveLength(0);
  expect(tree.root.findByType("row").props.accessibilityLabel).toContain("Oslo");
  act(() => tree.unmount());
});
test("split changes clamp to configured bounds and respect controlled size", () => {
  const change = mock();
  const tree = render(<Resizable first={<a />} second={<b />} max={70} size={45} onSizeChange={change} />);
  act(() => tree.root.findByType("slider").props.onChange(90));
  expect(change).toHaveBeenCalledWith(70);
  expect(tree.root.findByType("slider").props.value).toBe(45);
  act(() => tree.unmount());
});
