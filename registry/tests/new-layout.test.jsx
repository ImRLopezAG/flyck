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
  useScaledFontSize: () => (size) => size * 2,
  useAccessibility: () => ({ reduceMotion: true }),
}));
mock.module("nitro-ui-renderer", () => ({ Text: "text", View: "view", useColorScheme: () => "light" }));
let expanded = false;
mock.module("@flyck/ui", () => ({
  ListItem: ({ field, ...props }) => <button {...props}>{field}</button>,
  ProgressView: "spinner",
  Menu: "menu",
  SegmentedControl: "segments",
  useAdaptiveLayout: () => ({ expanded }),
}));
mock.module("../native/layout", () => ({ Row: "row", Stack: "stack", ButtonFace: "face" }));

const { Tabs } = await import("../native/tabs");
const { DirectionProvider } = await import("../native/direction");
const { Pagination, PaginationLoadMore } = await import("../native/pagination");
const { ButtonGroup } = await import("../native/button-group");
const { Breadcrumb } = await import("../native/breadcrumb");
const { NavigationMenu } = await import("../native/navigation-menu");
const { AspectRatio } = await import("../native/aspect-ratio");
const { Alert } = await import("../native/alert");
const { Item } = await import("../native/item");
const { Empty } = await import("../native/empty");
const { Kbd } = await import("../native/kbd");
function render(element) {
  let tree;
  act(() => {
    tree = create(element);
  });
  return tree;
}

test("tabs mount only the active page and preserve selection by ID across reorder", () => {
  const renderA = mock(() => <a />);
  const items = [
    { id: "a", title: "First", render: renderA },
    { id: "b", title: "Last", render: () => <b /> },
  ];
  const change = mock();
  const tree = render(<Tabs items={items} defaultValue="b" onValueChange={change} />);
  const segments = () => tree.root.findByType("segments").props;
  expect(renderA).not.toHaveBeenCalled();
  act(() => segments().onChange(0));
  expect(change).toHaveBeenCalledWith("a");
  expect(tree.root.findAllByType("a")).toHaveLength(1);
  act(() => tree.update(<Tabs items={[...items].reverse()} />));
  expect(segments().selectedIndex).toBe(1);
  act(() => tree.update(<Tabs items={items} value="b" onValueChange={change} />));
  act(() => segments().onChange(0));
  expect(segments().selectedIndex).toBe(1);
  act(() => tree.unmount());
});

test("compact breadcrumbs expose hidden ancestors through a native menu", () => {
  const onPress = mock();
  const links = [
    { title: "Home", id: "home", onPress },
    { title: "Docs", id: "docs", onPress },
  ];
  expanded = false;
  const tree = render(<Breadcrumb ancestors={links} current="Guide" />);
  expect(tree.root.findByType("menu").props.items.map((item) => item.title)).toEqual(["Docs"]);
  tree.root.findByType("menu").props.items[0].onPress();
  expect(onPress).toHaveBeenCalledTimes(1);
  expanded = true;
  act(() => tree.update(<Breadcrumb ancestors={links} current="Guide" />));
  expect(tree.root.findAllByType("menu")).toHaveLength(0);
  act(() =>
    tree.update(<NavigationMenu items={[links[0], { id: "more", title: "More", items: links }]} activeId="home" />),
  );
  expect(tree.root.findByType("button").props.accessibilityState).toBe("selected");
  expect(tree.root.findByType("row").props.layout.flexDirection).toBe("row");
  expect(tree.root.findByType("menu").props.items).toHaveLength(2);
  act(() => tree.unmount());
});

test("RTL pagination mirrors arrows, announces position and guards boundaries", () => {
  const change = mock();
  const tree = render(
    <DirectionProvider locale="ar-EG">
      <Pagination page={1} pageCount={2} onPageChange={change} />
    </DirectionProvider>,
  );
  const [prev, next] = tree.root.findAllByType("button");
  expect(tree.root.findByType("row").props.layout.flexDirection).toBe("row-reverse");
  expect(prev.props.onPress).toBeUndefined();
  expect(next.findByType("text").props.children).toBe("‹");
  expect(tree.root.findByType("accessible").props.accessibilityLabel).toBe("Page 1 of 2");
  next.props.onPress();
  expect(change).toHaveBeenCalledWith(2);
  act(() => tree.update(<PaginationLoadMore loading onPress={change} />));
  expect(tree.root.findByType("button").props.onPress).toBeUndefined();
  act(() => tree.unmount());
});

test("joined buttons keep separate hit areas and disabled actions", () => {
  const tree = render(
    <ButtonGroup
      items={[
        { id: "a", children: "A" },
        { id: "b", children: "B", disabled: true, onPress: mock() },
      ]}
    />,
  );
  expect(tree.root.findAllByType("button").map((node) => node.props.layout.minHeight)).toEqual([44, 44]);
  expect(tree.root.findAllByType("button")[1].props.onPress).toBeUndefined();
  expect(tree.root.findByType("row").props.layout.gap).toBe(0);
  act(() => tree.unmount());
});

test("ratio follows constrained width and rejects invalid values", () => {
  for (const ratio of [0, -1, Infinity, NaN]) expect(() => AspectRatio({ ratio })).toThrow(RangeError);
  const tree = render(<AspectRatio layout={{ width: 160 }} ratio={16 / 9} />);
  expect(tree.root.findByType("stack").props.layout).toMatchObject({ width: 160, aspectRatio: 16 / 9 });
  act(() => tree.unmount());
});

test("status and item slots scale text and keep actions separate", () => {
  const tree = render(<Alert title="Error" description="Offline" variant="destructive" action={<retry />} />);
  expect(tree.root.findAllByType("text").map((node) => node.props.fontSize)).toEqual([28, 28]);
  expect(tree.root.findAllByType("retry")).toHaveLength(1);
  act(() => tree.update(<Empty title="Nothing here" action={<retry />} />));
  expect(tree.root.findByType("text").props.fontSize).toBe(36);
  act(() => tree.update(<Item title="Copy" actions={<Kbd accessibilityLabel="Command">⌘</Kbd>} />));
  expect(tree.root.findByType("accessible").props.accessibilityLabel).toBe("Command");
  expect(tree.root.findAllByType("text")[1].props.fontSize).toBe(24);
  act(() => tree.unmount());
});
