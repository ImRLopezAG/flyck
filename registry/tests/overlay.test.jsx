/** @jsxRuntime classic */
/** @jsx react.createElement */
import { motionHosts } from "./motion";
import { expect, mock, test } from "bun:test";
import { createRequire } from "node:module";

// The editable files have no package of their own. Use the UI workspace's React.
const fromUI = createRequire(new URL("../../packages/ui/package.json", import.meta.url));
const react = fromUI("react");
const jsx = fromUI("react/jsx-runtime");
const dev = fromUI("react/jsx-dev-runtime");
mock.module("react", () => react);
mock.module("react/jsx-runtime", () => jsx);
mock.module("react/jsx-dev-runtime", () => dev);
const { create, act } = fromUI("react-test-renderer");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let back;
let screenReader = false;
const custom = mock(() => "toast-id");
mock.module("flyck", () => ({
  usePreventRemove: (_, close) => {
    back = close;
  },
}));
mock.module("flyck/motion", () => motionHosts(react.createElement, "view"));
mock.module("flyck/kit", () => ({
  useAccessibility: () => ({ screenReader }),
  useScaledFontSize: () => (size) => size,
  useToast: () => ({ custom }),
}));
mock.module("@flyck/ui", () => ({
  BottomSheet: ({ onDismiss, ...props }) => {
    const [visible, setVisible] = react.useState(true);
    return visible ? (
      <sheet
        {...props}
        onDismiss={() => {
          setVisible(false);
          onDismiss();
        }}
      />
    ) : null;
  },
  Icon: "icon",
  ScrollView: "scroll",
  toast: { custom },
  useAdaptiveLayout: () => ({ expanded: false, width: 390, height: 800 }),
}));
mock.module("nitro-ui-renderer", () => ({
  Text: "text",
  View: "view",
  ScrollViewContent: "content",
  TapGestureRecognizer: class {},
  useColorScheme: () => "light",
  useKeyboardInset: () => 260,
  useSafeAreaInsets: () => ({ left: 0, right: 0, bottom: 34, top: 48 }),
}));
mock.module("../native/layout", () => ({ Row: "row", Stack: "stack" }));
const { useColors } = await import("../native/theme");
mock.module("../native/button", () => ({
  Button: (props) => <button {...props} background={useColors().background} />,
}));

const { Dialog, DialogContent, DialogTrigger } = await import("../native/dialog");
const { Sheet, SheetContent } = await import("../native/sheet");
const { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } = await import("../native/select");
const { toast } = await import("../native/toast");

function render(element) {
  let tree;
  act(() => {
    tree = create(element);
  });
  return tree;
}

test("dialog opens, avoids the keyboard and responds to route Back, close and backdrop", () => {
  const tree = render(
    <Dialog>
      <DialogTrigger>Open</DialogTrigger>
      <DialogContent>Body</DialogContent>
    </Dialog>,
  );
  const open = () => act(() => tree.root.findByType("button").props.onPress());
  open();
  expect(tree.root.findAllByType("view")[0].props.layout.paddingBottom).toBe(276);
  act(() => back());
  expect(tree.root.findAllByType("scroll")).toHaveLength(0);
  open();
  act(() =>
    tree.root
      .findAllByType("button")
      .find((node) => node.props.accessibilityLabel === "Close")
      .props.onPress(),
  );
  open();
  act(() =>
    tree.root
      .findAllByType("view")
      .find((node) => node.props.gestureRecognizers)
      .props.gestureRecognizers[0].onTap(),
  );
  expect(tree.root.findAllByType("scroll")).toHaveLength(0);
  act(() => tree.unmount());
});

test("native dismissal requests a controlled sheet change without overriding the owner", () => {
  const changed = mock();
  const tree = render(
    <Sheet open onOpenChange={changed}>
      <SheetContent side="bottom">Body</SheetContent>
    </Sheet>,
  );
  // A sheet launched from a small trigger must still have a usable viewport.
  const host = tree.root.findByType("sheet").parent.parent;
  expect(host.props.layout).toMatchObject({ position: "absolute", width: 390, height: 540 });
  expect(tree.root.findByType("scroll").props.layout.height).toBe(222);
  act(() => tree.root.findByType("sheet").props.onDismiss());
  expect(changed).toHaveBeenCalledWith(false);
  expect(tree.root.findByType("sheet").props.open).toBe(true);
  act(() => tree.unmount());
});

test("select displays labels before opening, ignores disabled choices and dismisses after choosing", () => {
  const changed = mock();
  const tree = render(
    <Select defaultValue="us" onValueChange={changed}>
      <SelectTrigger accessibilityLabel="Country">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value="us">United States</SelectItem>
          <SelectItem value="ca" disabled>
            Canada
          </SelectItem>
          <SelectItem value="do">Dominican Republic</SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>,
  );
  const press = (accessibilityLabel) => act(() => tree.root.findByProps({ accessibilityLabel }).props.onPress());
  press("Country, United States");
  press("Canada");
  expect(changed).not.toHaveBeenCalled();
  press("Dominican Republic");
  expect(changed).toHaveBeenCalledWith("do");
  expect(tree.root.findAllByType("sheet")).toHaveLength(0);
  expect(tree.root.findByType("text").children).toEqual(["Dominican Republic"]);
  act(() => tree.unmount());
});

test("toast passes announcement text to the queue and dismisses before its action", () => {
  const events = [];
  const id = toast({ title: "Saved", action: { label: "Undo", onPress: () => events.push("undo") } });
  expect(id).toBe("toast-id");
  const [present, options] = custom.mock.calls[0];
  expect(options.title).toBe("Saved");
  const tree = render(present({ dismiss: () => events.push("dismiss") }));
  act(() => tree.root.findByProps({ children: "Undo" }).props.onPress());
  expect(events).toEqual(["dismiss", "undo"]);
  act(() => tree.unmount());
});

test("screen readers get a native modal instead of a visually overlaid route", () => {
  screenReader = true;
  try {
    const tree = render(
      <Dialog defaultOpen>
        <DialogContent>Body</DialogContent>
      </Dialog>,
    );
    expect(tree.root.findByType("sheet").props.open).toBe(true);
    act(() => tree.root.findByType("sheet").props.onDismiss());
    expect(tree.root.findAllByType("sheet")).toHaveLength(0);
    act(() => tree.unmount());
  } finally {
    screenReader = false;
  }
});

test("an explicitly undefined selection stays controlled and can be cleared", () => {
  const change = mock();
  const renderSelect = (value) => (
    <Select value={value} onValueChange={change} open>
      <SelectTrigger accessibilityLabel="Country">
        <SelectValue placeholder="Choose" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="us">USA</SelectItem>
      </SelectContent>
    </Select>
  );
  const tree = render(renderSelect(undefined));
  act(() => tree.root.findByProps({ accessibilityLabel: "USA" }).props.onPress());
  expect(change).toHaveBeenCalledWith("us");
  expect(tree.root.findAllByType("text")[0].children).toEqual(["Choose"]);
  act(() => tree.update(renderSelect("us")));
  act(() => tree.update(renderSelect(undefined)));
  expect(tree.root.findAllByType("text")[0].children).toEqual(["Choose"]);
  act(() => tree.unmount());
});

test("a route toast carries its theme into the action subtree", async () => {
  const { ThemeProvider } = await import("../native/theme");
  const { useToast } = await import("../native/toast");
  function Route() {
    const { toast } = useToast();
    return <trigger onPress={() => toast({ title: "Saved", action: { label: "Undo", onPress() {} } })} />;
  }
  const route = render(
    <ThemeProvider mode="dark" palette="slate">
      <Route />
    </ThemeProvider>,
  );
  act(() => route.root.findByType("trigger").props.onPress());
  const [present] = custom.mock.calls.at(-1);
  const root = render(present({ dismiss() {} }));
  const action = root.root.findAllByType("button").find((node) => node.props.children === "Undo");
  expect(action.props.background).toBe("#020618");
  act(() => {
    root.unmount();
    route.unmount();
  });
});
