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
  useAccessibility: () => ({ screenReader: true }),
}));
mock.module("nitro-ui-renderer", () => ({ View: "view", Text: "text", useColorScheme: () => "light" }));
mock.module("@flyck/ui", () => ({
  ListItem: ({ field, ...props }) => <row {...props}>{field}</row>,
  ProgressView: "spinner",
  TextField: "input",
  useAdaptiveLayout: () => ({ width: 390 }),
}));
mock.module("../native/layout", () => ({ ButtonFace: "face", InputFrame: "frame", Stack: "stack" }));

const { Button } = await import("../native/button");
const { Switch } = await import("../native/switch");
const { Field, FieldLabel, FieldError } = await import("../native/field");
const { Input } = await import("../native/input");

function render(element, focus = mock()) {
  let tree;
  act(() => {
    tree = create(element, { createNodeMock: ({ type }) => (type === "input" ? { focus } : null) });
  });
  return tree;
}

test("buttons reserve their hit area and suppress disabled and loading actions", () => {
  const press = mock();
  const tree = render(
    <Button size="xs" onPress={press}>
      Save
    </Button>,
  );
  const row = () => tree.root.findByType("row").props;
  expect(row().pressedStyle).toEqual({ opacity: 0.82, scale: 0.97, duration: 0.09 });
  expect(row().layout.minHeight).toBe(44);
  expect(tree.root.findByType("face").props.layout.minHeight).toBe(24);
  expect(row().accessibilityLabel).toBe("Save");
  act(() => row().onPress());
  expect(press).toHaveBeenCalledTimes(1);
  act(() =>
    tree.update(
      <Button disabled onPress={press}>
        Save
      </Button>,
    ),
  );
  expect(row().pressedStyle).toBeUndefined();
  expect(row().onPress).toBeUndefined();
  act(() =>
    tree.update(
      <Button loading onPress={press}>
        Save
      </Button>,
    ),
  );
  expect(row().onPress).toBeUndefined();
  expect(tree.root.findAllByType("spinner")).toHaveLength(1);
  act(() => tree.unmount());
});

test("a switch reports changes and respects controlled and disabled values", () => {
  const change = mock();
  const tree = render(<Switch accessibilityLabel="Updates" defaultChecked onCheckedChange={change} />);
  const row = () => tree.root.findByType("row").props;
  const thumb = () => tree.root.findAllByType("view").find((node) => node.props.animate?.x !== undefined).props;
  expect(thumb().animate.x).toBe(14);
  expect(thumb().transition.type).toBe("spring");
  expect(row().accessibilityState).toBe("checked");
  act(() => row().onPress());
  expect(thumb().animate.x).toBe(0);
  expect(change).toHaveBeenCalledWith(false);
  expect(row().accessibilityState).toBe("unchecked");
  act(() => tree.update(<Switch accessibilityLabel="Updates" checked onCheckedChange={change} />));
  act(() => row().onPress());
  expect(row().accessibilityState).toBe("checked");
  act(() => tree.update(<Switch accessibilityLabel="Updates" disabled onCheckedChange={change} />));
  expect(row().onPress).toBeUndefined();
  act(() => tree.unmount());
});

test("a label focuses its native input and forwards validation and editing state", () => {
  const focus = mock(() => true);
  const change = mock();
  const tree = render(
    <Field>
      <FieldLabel>Email</FieldLabel>
      <Input defaultValue="a" onChangeText={change} />
      <FieldError>Invalid email</FieldError>
    </Field>,
    focus,
  );
  const input = () => tree.root.findByType("input").props;
  expect(input().label).toBe("Email, Invalid email");
  expect(tree.root.findByType("frame").props.style.borderColor).toBe("#e7000b");
  act(() => {
    tree.root.findByType("row").props.onPress();
  });
  expect(focus).toHaveBeenCalledTimes(1);
  act(() => input().onChangeText("b"));
  expect(change).toHaveBeenCalledWith("b");
  expect(input().value).toBe("b");
  act(() => tree.update(<Input value="external" onChangeText={change} />));
  act(() => input().onChangeText("requested"));
  expect(change).toHaveBeenCalledWith("requested");
  expect(input().value).toBe("external");
  act(() => tree.unmount());
});
