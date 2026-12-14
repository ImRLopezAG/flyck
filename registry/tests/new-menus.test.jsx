/** @jsxRuntime classic */
/** @jsx react.createElement */
import { motionHosts } from "./motion";
import { expect, mock, test } from "bun:test";
import { createRequire } from "node:module";

const fromUI = createRequire(new URL("../../packages/ui/package.json", import.meta.url));
const react = fromUI("react");
const jsx = fromUI("react/jsx-runtime");
const dev = fromUI("react/jsx-dev-runtime");
mock.module("react", () => react);
mock.module("react/jsx-runtime", () => jsx);
mock.module("react/jsx-dev-runtime", () => dev);
const { create, act } = fromUI("react-test-renderer");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let expanded = false;
let screenReader = false;
let back;
const show = mock(async () => null);
const custom = mock(() => "id");
const dismiss = mock(() => {});
mock.module("@flyck/ui", () => ({
  Menu: "menu",
  ContextMenu: "context",
  Icon: "icon",
  BottomSheet: "sheet",
  ScrollView: "scroll",
  AlertDialog: { show },
  toast: { custom, dismiss },
  useAdaptiveLayout: () => ({ expanded, height: 800, width: 400 }),
}));
mock.module("flyck", () => ({
  usePreventRemove: (_, close) => {
    back = close;
  },
}));
mock.module("flyck/motion", () => motionHosts(react.createElement, "motion"));
mock.module("flyck/kit", () => ({
  useScaledFontSize: () => (size) => size * 2,
  useAccessibility: () => ({ screenReader }),
  useToast: () => ({ custom, dismiss }),
}));
mock.module("nitro-ui-renderer", () => ({
  View: "view",
  Text: "text",
  ScrollViewContent: "content",
  GestureRecognizerState: { Began: 1 },
  TapGestureRecognizer: class {},
  LongPressGestureRecognizer: class {},
  useColorScheme: () => "light",
  useKeyboardInset: () => 0,
  useSafeAreaInsets: () => ({ top: 40, left: 0, right: 0, bottom: 20 }),
}));
mock.module("../native/layout", () => ({ Stack: "stack", Row: "row" }));
mock.module("../native/button", () => ({ Button: "button" }));

const { Accordion, AccordionTrigger, AccordionItem, AccordionContent } = await import("../native/accordion");
const { Collapsible, CollapsibleTrigger, CollapsibleContent } = await import("../native/collapsible");
const { ContextMenu } = await import("../native/context-menu");
const { Menubar } = await import("../native/menubar");
const { showAlertDialog } = await import("../native/alert-dialog");
const { Drawer, DrawerContent, DrawerTrigger } = await import("../native/drawer");
const { toast } = await import("../native/sonner");
const { popoverPosition } = await import("../native/popover");
const { Tooltip, TooltipContent, TooltipTrigger } = await import("../native/tooltip");
const { HoverCard, HoverCardContent, HoverCardTrigger } = await import("../native/hover-card");

function render(element) {
  let tree;
  act(() => {
    tree = create(element, {
      createNodeMock: ({ props }) => ({
        getFrameInWindow: () =>
          props.layout?.position === "absolute"
            ? { x: 0, y: 0, width: 400, height: 800 }
            : { x: 40, y: 50, width: 100, height: 44 },
      }),
    });
  });
  return tree;
}
const press = (tree, index = 0) => act(() => tree.root.findAllByType("button")[index].props.onPress());
test("accordion keeps one or multiple items expanded", () => {
  const items = ["Alpha", "Beta"].map((value) => (
    <AccordionItem key={value} value={value}>
      <AccordionTrigger>{value}</AccordionTrigger>
      <AccordionContent>{value}</AccordionContent>
    </AccordionItem>
  ));
  const single = render(<Accordion>{items}</Accordion>);
  press(single);
  press(single, 1);
  press(single, 1);
  expect(single.root.findAllByType("button").map((button) => button.props.accessibilityLabel)).toEqual([
    "Alpha, collapsed",
    "Beta, expanded",
  ]);
  const multi = render(
    <Accordion type="multiple" defaultValue={["Alpha"]}>
      {items}
    </Accordion>,
  );
  press(multi, 1);
  expect(multi.root.findAllByType("motion")).toHaveLength(2);
  press(multi);
  expect(multi.root.findByType("motion").findByType("text").props.children).toBe("Beta");
});
test("controlled disclosure waits for its owner", () => {
  const change = mock(() => {});
  const tree = render(
    <Collapsible open={false} onOpenChange={change}>
      <CollapsibleTrigger>More</CollapsibleTrigger>
      <CollapsibleContent>Details</CollapsibleContent>
    </Collapsible>,
  );
  press(tree);
  expect(change).toHaveBeenCalledWith(true);
  expect(tree.root.findAllByType("motion")).toHaveLength(0);
  expect(tree.root.findByType("text").props.fontSize).toBe(28);
});
test("native confirmation handles dismissal, cancellation and destructive choices", async () => {
  const onConfirm = mock(() => {}),
    onCancel = mock(() => {});
  const options = { title: "Delete?", action: "Delete", destructive: true, onConfirm, onCancel };
  await showAlertDialog(options);
  const { actions } = show.mock.calls[0][0];
  expect(actions.map((item) => item.role)).toEqual(["cancel", "destructive"]);
  for (const action of actions) {
    show.mockResolvedValueOnce(action);
    await showAlertDialog(options);
  }
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(onCancel).toHaveBeenCalledTimes(2);
});
test("context menu has equivalent tap actions and menubar collapses by width", () => {
  const items = [
    { title: "Pin", checked: true, onPress: mock(() => {}) },
    { title: "Remove", disabled: true, destructive: true },
  ];
  const tree = render(
    <ContextMenu items={items}>
      <view />
    </ContextMenu>,
  );
  const actions = tree.root.findByType("context").props.items;
  expect(actions).toEqual(tree.root.findByType("menu").props.items);
  expect(actions[0].title).toBe("☑ Pin");
  expect(actions[1]).toEqual(items[1]);
  const menus = [
    { title: "File", items },
    { title: "Edit", items, disabled: true },
  ];
  const bar = render(<Menubar menus={menus} />);
  expect(bar.root.findByType("menu").props.items[2].disabled).toBe(true);
  expanded = true;
  act(() => bar.update(<Menubar menus={menus} />));
  expect(bar.root.findAllByType("menu")).toHaveLength(2);
  expanded = false;
});
test("drawer follows native swipe dismissal", () => {
  const tree = render(
    <Drawer>
      <DrawerTrigger>Open</DrawerTrigger>
      <DrawerContent>Body</DrawerContent>
    </Drawer>,
  );
  press(tree);
  act(() => tree.root.findByType("sheet").props.onDismiss());
  expect(tree.root.findAllByType("sheet")).toHaveLength(0);
});
test("popover clamps against window edges and flips above the keyboard", () => {
  const root = { x: 12, y: 20, width: 320, height: 720 };
  const insets = { left: 10, right: 20, top: 20, bottom: 30 };
  const anchor = { x: 302, y: 350, width: 24, height: 40 };
  expect(popoverPosition(anchor, root, insets, 260, 180)).toEqual({
    left: 112,
    width: 180,
    bottom: 396,
    maxHeight: 296,
  });
  expect(popoverPosition({ ...anchor, y: 70 }, root, insets, 0, 400)).toEqual({
    left: 18,
    width: 274,
    top: 96,
    maxHeight: 586,
  });
});
test("long press tooltip measures the trigger and handles outside tap and Back", async () => {
  const tree = render(
    <Tooltip>
      <TooltipTrigger>Info</TooltipTrigger>
      <TooltipContent>Details</TooltipContent>
    </Tooltip>,
  );
  act(() => tree.root.findByType("view").props.gestureRecognizers[0].onLongPress({ state: 1 }));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
  expect(tree.root.findByType("motion").props.layout.top).toBe(100);
  const backdrop = tree.root.findAllByType("view").find((node) => node.props.gestureRecognizers?.[0]?.onTap);
  act(() => backdrop.props.gestureRecognizers[0].onTap());
  expect(tree.root.findAllByType("motion")).toHaveLength(0);
  press(tree);
  act(() => back());
  expect(tree.root.findAllByType("view")).toHaveLength(1);
});
test("press preview uses a native modal under a screen reader", () => {
  screenReader = true;
  const tree = render(
    <HoverCard>
      <HoverCardTrigger>Author</HoverCardTrigger>
      <HoverCardContent>Bio</HoverCardContent>
    </HoverCard>,
  );
  press(tree);
  expect(tree.root.findByType("sheet").findByType("text").props.children).toBe("Bio");
  press(tree, 1);
  expect(tree.root.findAllByType("sheet")).toHaveLength(0);
  screenReader = false;
});
test("sonner uses the toast queue and invokes the action after dismissal", () => {
  const order = [];
  const id = toast.error("Failed", { action: { label: "Retry", onPress: () => order.push("retry") } });
  const [present, options] = custom.mock.calls[0];
  expect(options.title).toBe("Failed");
  const tree = render(present({ dismiss: () => order.push("dismiss") }));
  press(tree);
  expect(order).toEqual(["dismiss", "retry"]);
  toast.dismiss(id);
  expect(dismiss).toHaveBeenCalledWith("id");
});
