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
mock.module("flyck", () => ({ usePreventRemove: () => {} }));
mock.module("flyck/motion", () => motionHosts(react.createElement, "view"));
mock.module("flyck/kit", () => ({
  useAccessibility: () => ({ screenReader: false }),
  useScaledFontSize: () => (size) => size,
}));
mock.module("@flyck/ui", () => ({
  List: "List",
  BottomSheet: "sheet",
  Icon: "icon",
  ScrollView: "scroll",
  useAdaptiveLayout: () => ({ expanded: false, height: 800 }),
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
mock.module("../native/button", () => ({ Button: "button" }));

const { Calendar } = await import("../native/calendar");
const { DataTable } = await import("../native/data-table");
const { SidebarProvider, Sidebar, SidebarTrigger, SidebarInset, SidebarMenuButton } = await import("../native/sidebar");
const render = (input) => {
  let tree;
  act(() => {
    tree = create(input);
  });
  return tree;
};
test("calendar selects, clears and moves from December to January", () => {
  const select = mock();
  const tree = render(<Calendar today={new Date(2026, 11, 14)} onSelect={select} />);
  const press = (label) => act(() => tree.root.findByProps({ accessibilityLabel: label }).props.onPress());
  press("Today, Monday, December 14, 2026");
  expect(select.mock.calls[0][0].getDate()).toBe(14);
  press("Today, Monday, December 14, 2026");
  expect(select.mock.calls[1][0]).toBe(undefined);
  press("Next month");
  expect(tree.root.findByProps({ accessibilityLabel: "Friday, January 1, 2027" })).toBeDefined();
  act(() => tree.unmount());
});
test("a menu action closes the compact sidebar and the trigger reopens it", () => {
  const tree = render(
    <SidebarProvider defaultOpenMobile>
      <Sidebar>
        <SidebarMenuButton>Go</SidebarMenuButton>
      </Sidebar>
      <SidebarInset>
        <SidebarTrigger />
      </SidebarInset>
    </SidebarProvider>,
  );
  expect(tree.root.findByType("scroll")).toBeDefined();
  act(() =>
    tree.root
      .findAllByType("button")
      .find((node) => node.props.children === "Go")
      .props.onPress(),
  );
  expect(tree.root.findAllByType("scroll")).toHaveLength(0);
  act(() => tree.root.findByProps({ accessibilityLabel: "Open sidebar" }).props.onPress());
  expect(tree.root.findByType("scroll")).toBeDefined();
  act(() => tree.unmount());
});
test("sortable headers reorder the virtualized list in both directions", () => {
  const tree = render(
    <DataTable
      data={[2, 5, 1]}
      getRowId={String}
      columns={[{ id: "id", header: "ID", cell: String, compare: (a, b) => a - b }]}
    />,
  );
  act(() => tree.root.findByType("button").props.onPress());
  expect(tree.root.findByType("List").props.data).toEqual([1, 2, 5]);
  act(() => tree.root.findByType("button").props.onPress());
  expect(tree.root.findByType("List").props.data).toEqual([5, 2, 1]);
  act(() => tree.root.findByType("button").props.onPress());
  expect(tree.root.findByType("List").props.data).toEqual([2, 5, 1]);
  act(() => tree.unmount());
});

test("a recycled cell never shows another record's local state", () => {
  function Stateful({ id }) {
    const [value] = react.useState(id);
    return <text>{value}</text>;
  }
  for (const compact of [true, false]) {
    const table = render(
      <DataTable
        compact={compact}
        data={["A", "B"]}
        getRowId={String}
        columns={[{ id: "record", header: "Record", cell: (id) => <Stateful id={id} /> }]}
      />,
    );
    const { renderItem } = table.root.findByType("List").props;
    const slot = render(renderItem({ item: "A" }));
    act(() => slot.update(renderItem({ item: "B" })));
    expect(slot.root.findByType(Stateful).findByType("text").children).toEqual(["B"]);
    act(() => {
      slot.unmount();
      table.unmount();
    });
  }
});
