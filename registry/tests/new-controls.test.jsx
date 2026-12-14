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
  useScaledFontSize: () => (size) => size,
  useAccessibility: () => ({ screenReader: true, reduceMotion: true }),
}));
mock.module("nitro-ui-core", () => ({ Platform: { OS: "android" } }));
mock.module("nitro-ui-renderer", () => ({ View: "view", Text: "text", useColorScheme: () => "light" }));
mock.module("@flyck/ui", () => ({
  ListItem: ({ field, ...props }) => <row {...props}>{field}</row>,
  Picker: "picker",
  RadioGroup: "radio",
  DatePicker: "date",
  Slider: "slider",
  Checkbox: "checkbox",
  ProgressView: "progress",
  TextField: "input",
  useAdaptiveLayout: () => ({ width: 390 }),
}));
mock.module("../native/layout", () => ({ ButtonFace: "face", InputFrame: "frame", Stack: "stack", Row: "line" }));

const { NativeSelect } = await import("../native/native-select");
const { RadioGroup } = await import("../native/radio-group");
const { ToggleGroup } = await import("../native/toggle-group");
const { Checkbox } = await import("../native/checkbox");
const { DatePicker } = await import("../native/date-picker");
const { Spinner } = await import("../native/spinner");
const { Progress } = await import("../native/progress");
const { Skeleton } = await import("../native/skeleton");
const { Slider } = await import("../native/slider");
const { InputOTP } = await import("../native/input-otp");
const { InputGroup } = await import("../native/input-group");
const { Textarea } = await import("../native/textarea");

function render(element) {
  let tree;
  act(() => {
    tree = create(element);
  });
  return (type, index = 0) => tree.root.findAllByType(type)[index]?.props;
}

const options = [
  { label: "One", value: "a" },
  { label: "Two", value: "b" },
];
for (const [Control, host] of [
  [NativeSelect, "picker"],
  [RadioGroup, "radio"],
]) {
  test(host + " maps indexes to stable values and ignores disabled or stale selections", () => {
    const change = mock();
    const field = (disabled) =>
      render(<Control label="Choose" options={options} value="b" onValueChange={change} disabled={disabled} />)(host);
    const active = field(false);
    expect(active.selectedIndex).toBe(1);
    expect(active.title).toBe("Choose");
    active.onChange(1);
    active.onChange(-1);
    field(true).onChange(0);
    active.onChange(0);
    expect(change.mock.calls).toEqual([["a"]]);
  });
}

test("mixed checkbox announces partial selection and promotes to checked", () => {
  const change = mock();
  const row = render(<Checkbox label="All" checked="indeterminate" onCheckedChange={change} />)("row");
  expect(row.accessibilityLabel).toContain("Partially checked");
  row.onPress();
  expect(change).toHaveBeenCalledWith(true);
  render(<Checkbox label="All" checked disabled onCheckedChange={change} />)("checkbox").onChange(false);
  expect(change).toHaveBeenCalledTimes(1);
});

test("toggle selection persists separately from press feedback", () => {
  const change = mock();
  const multiple = render(
    <ToggleGroup label="Columns" options={options} type="multiple" value={["a"]} onValueChange={change} />,
  );
  expect(multiple("row").accessibilityState).toBe("selected");
  expect(multiple("row").pressedStyle).toBeDefined();
  multiple("row", 1).onPress();
  multiple("row").onPress();
  const single = render(
    <ToggleGroup label="Columns" options={options} type="single" value="b" onValueChange={change} />,
  );
  single("row", 1).onPress();
  single("row").onPress();
  expect(change.mock.calls).toEqual([[["a", "b"]], [[]], [null], ["a"]]);
});

test("date picker preserves civil days and inclusive limits", () => {
  const change = mock();
  const date = render(
    <DatePicker label="Day" min="2024-02-29" max="2024-03-11" value="2024-03-10" onValueChange={change} />,
  )("date");
  expect(date.value.getHours()).toBe(12);
  expect(date.value.getDate()).toBe(10);
  date.onChange(new Date(2024, 2, 11, 23));
  date.onChange(new Date(2024, 1, 29, 0));
  date.onChange(new Date(2024, 2, 12));
  expect(change.mock.calls).toEqual([["2024-03-11"], ["2024-02-29"]]);
});

test("reduced motion keeps the loading label and skeleton size without a spinner or pulse", () => {
  const spinner = render(<Spinner label="Sending" />);
  expect(spinner("progress")).toBeUndefined();
  expect(spinner("text").children).toBe("Sending");
  const skeleton = render(<Skeleton layout={{ height: 44 }} />)("view");
  expect(skeleton.layout.height).toBe(44);
  expect(skeleton.transition.duration).toBe(0);
});

test("progress reports coarse updates and clamps completion", () => {
  const part = render(<Progress label="Copy" max={200} value={99} />);
  expect(part("progress").value).toBe(0.495);
  expect(part("text").children).toBe("Copy · 45%");
  expect(render(<Progress label="Copy" value={123} />)("progress").value).toBe(1);
});

test("slider snaps from minimum and clamps to range", () => {
  const change = mock();
  const field = render(<Slider label="Speed" min={-1} max={1} step={0.1} value={-2} onValueChange={change} />)(
    "slider",
  );
  expect(field.value).toBe(0);
  field.onChange(13.00000001);
  field.onChange(25);
  expect(change.mock.calls).toEqual([[0.3], [1]]);
});

test("one OTP editor handles autofill and numeric paste", () => {
  const change = mock();
  const find = render(<InputOTP label="Code" value="" onChangeText={change} />);
  expect(find("input", 1)).toBeUndefined();
  expect(find("input").autoComplete).toBe("oneTimeCode");
  find("input").onChangeText("01-23 4567");
  expect(change).toHaveBeenCalledWith("012345");
});

test("input clear has its own target and textarea delegates growth to the native field", () => {
  const change = mock();
  const find = render(<InputGroup label="URL" value="example" prefix="https://" clearable onChangeText={change} />);
  expect(find("row").layout.minHeight).toBe(44);
  find("row").onPress();
  expect(change).toHaveBeenCalledWith("");
  const editor = render(<Textarea label="Message" value="" maxLines={4} onChangeText={change} />)("input");
  expect(editor.multiline).toEqual({ maxLines: 4 });
});

test("native float bounds stay distinct for large offsets and decimal ticks", () => {
  const change = mock();
  const field = render(<Slider label="Offset" min={1e9} max={1e9 + 1} value={1e9} step={1} onValueChange={change} />)(
    "slider",
  );
  expect(Math.fround(field.min)).toBeLessThan(Math.fround(field.max));
  field.onChange(1);
  expect(change).toHaveBeenCalledWith(1e9 + 1);
  const decimal = render(<Slider label="Ratio" min={0} max={0.3} value={0.1} step={0.1} onValueChange={change} />)(
    "slider",
  );
  expect(decimal).toMatchObject({ min: 0, max: 3, step: 1, value: 1 });
  decimal.onChange(2);
  expect(change).toHaveBeenLastCalledWith(0.2);
});
