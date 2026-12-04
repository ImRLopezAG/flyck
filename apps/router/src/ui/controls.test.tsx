import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { renderedNativeViews } from "../../test/stubs/nitro-ui-renderer";
import { RouterContext } from "../router/context";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { inMatchScope } from "../native/screenOptions";
import {
  Button,
  ContextMenu,
  DropdownMenu,
  IconButton,
  Menu,
  Picker,
  SegmentedButton,
  SegmentedControl,
} from "./index";

const settle = (ms = 10) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function notesApp() {
  const loader = vi.fn(async ({ params }: { params: { id: string } }) => `note ${params.id}`);
  const root = createRootRoute();
  const notes = createRoute({ getParentRoute: () => root, path: "notes" });
  const note = createRoute({ getParentRoute: () => root, path: "notes/$id", loader } as never);
  const router = createRouter({ routeTree: root.addChildren([notes, note]), initialHref: "/notes" });
  return { router, loader };
}

/** Renders `element` under `router` and returns the props of the last native view it drew. */
function draw(element: ReactElement, router?: unknown) {
  renderedNativeViews.length = 0;
  renderToString(
    router === undefined ? element : createElement(RouterContext.Provider, { value: router as never }, element),
  );
  return renderedNativeViews.at(-1)!;
}

type Callbacks = { onPress(): void; onPressIn(): void; onMenuOpen(): void; onMenuSelect(index: number): void };

describe("Button", () => {
  it("press-in on a `to` Button starts the target's loader before release, and the press navigates", async () => {
    const { router, loader } = notesApp();
    await settle();
    const view = draw(<Button title="Open" to="/notes/$id" params={{ id: "7" }} />, router);
    expect(view.name).toBe("NitroRouterButton");
    (view.props as unknown as Callbacks).onPressIn();
    await settle();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(router.state.location.pathname).toBe("/notes");

    (view.props as unknown as Callbacks).onPress();
    await settle();
    expect(router.state.location.pathname).toBe("/notes/7");
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("onPress returning false keeps the screen, and a disabled Button neither loads nor navigates", async () => {
    const { router, loader } = notesApp();
    await settle();
    const stay = draw(<Button title="Stay" to="/notes/$id" params={{ id: "1" }} onPress={() => false} />, router);
    (stay.props as unknown as Callbacks).onPress();
    const off = draw(<Button title="Off" disabled to="/notes/$id" params={{ id: "2" }} />, router);
    (off.props as unknown as Callbacks).onPressIn();
    (off.props as unknown as Callbacks).onPress();
    await settle();
    expect(router.state.location.pathname).toBe("/notes");
    expect(loader).not.toHaveBeenCalled();
  });

  it("renders without a router when it has no target", () => {
    const onPress = vi.fn();
    const view = draw(<Button title="Hi" onPress={onPress} />);
    (view.props as unknown as Callbacks).onPress();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("the platform's options win over the shared props", () => {
    const view = draw(<Button title="Save" size="small" ios={{ variant: "glass", size: "large" }} />);
    expect(view.props).toMatchObject({ title: "Save", variant: "glass", size: "large", iconOnly: false });
  });

  it("IconButton renders the same native button, showing only the icon", () => {
    const button = draw(<Button title="Add" icon="plus" />);
    const icon = draw(<IconButton title="Add" icon="plus" />);
    expect(icon.name).toBe(button.name);
    expect(icon.props).toMatchObject({ icon: "plus", title: "Add", iconOnly: true });
  });
});

describe("Menu and ContextMenu", () => {
  it("a Menu item with `to` navigates when picked; opening the menu starts its targets loading", async () => {
    const { router, loader } = notesApp();
    await settle();
    const view = draw(
      <Menu
        title="More"
        items={[
          { title: "Delete", destructive: true, onPress: () => false },
          { title: "Note 3", to: "/notes/$id", params: { id: "3" } },
        ]}
      />,
      router,
    );
    expect(view.props.menu).toEqual([{ title: "Delete", destructive: true }, { title: "Note 3" }]);
    (view.props as unknown as Callbacks).onMenuOpen();
    await settle();
    expect(loader).toHaveBeenCalledTimes(1);
    (view.props as unknown as Callbacks).onMenuSelect(0);
    await settle();
    expect(router.state.location.pathname).toBe("/notes");
    (view.props as unknown as Callbacks).onMenuSelect(1);
    await settle();
    expect(router.state.location.pathname).toBe("/notes/3");
  });

  it("a ContextMenu wraps its children and navigates from its items", async () => {
    const { router } = notesApp();
    await settle();
    renderedNativeViews.length = 0;
    const html = renderToString(
      createElement(
        RouterContext.Provider,
        { value: router },
        <ContextMenu items={[{ title: "Open", to: "/notes/$id", params: { id: "9" } }]}>
          <Button title="Child" />
        </ContextMenu>,
      ),
    );
    expect(html).toContain("<NitroRouterContextMenu>");
    const menu = renderedNativeViews.find((view) => view.name === "NitroRouterContextMenu")!;
    (menu.props as unknown as Callbacks).onMenuSelect(0);
    await settle();
    expect(router.state.location.pathname).toBe("/notes/9");
  });

  it("platform names are the same components", () => {
    expect(DropdownMenu).toBe(Menu);
    expect(SegmentedButton).toBe(SegmentedControl);
    expect(Picker).toBe(SegmentedControl);
  });
});

describe("SegmentedControl", () => {
  it("shows the selected segment and reports a change", () => {
    const onChange = vi.fn();
    const view = draw(<SegmentedControl segments={["Day", "Week"]} selectedIndex={1} onChange={onChange} />);
    expect(view.props).toMatchObject({ segments: ["Day", "Week"], selectedIndex: 1, disabled: false });
    (view.props.onChange as (index: number) => void)(0);
    expect(onChange).toHaveBeenCalledWith(0);
  });
});

describe("headerRightItems and toolbarItems", () => {
  it("become separate native bar buttons, with presses, menus and targets routed back", async () => {
    const { router } = notesApp();
    await settle();
    const share = vi.fn();
    const shelve = vi.fn();
    const options = inMatchScope(
      {
        headerRightItems: [
          { icon: "square.and.arrow.up", title: "Share", onPress: share },
          {
            icon: "ellipsis.circle",
            title: "More",
            menu: [{ title: "Note 42", to: "/notes/$id", params: { id: "42" } }],
          },
          { icon: "trash", title: "Delete", disabled: true, android: { icon: "ic_menu_delete" } },
        ],
        toolbarItems: [
          { title: "Shelve", onPress: shelve },
          { icon: "plus", title: "Add", to: "/notes" },
        ],
      },
      { matches: [], routeId: undefined },
      router,
    );
    expect(options.headerRight).toBeUndefined();
    expect(options.headerRightItems).toBeUndefined();
    expect(options.headerRightBarItems).toEqual([
      { title: "Share", icon: "square.and.arrow.up" },
      { title: "More", icon: "ellipsis.circle", menu: [{ title: "Note 42" }] },
      { title: "Delete", icon: "trash", disabled: true },
    ]);
    expect(options.toolbarItems).toEqual([{ title: "Shelve" }, { title: "Add", icon: "plus" }]);
    const press = options.onBarItemPress as (placement: string, index: number, menuIndex: number) => void;
    press("header", 0, -1);
    expect(share).toHaveBeenCalledTimes(1);
    press("toolbar", 0, -1);
    expect(shelve).toHaveBeenCalledTimes(1);
    press("header", 1, 0);
    await settle();
    expect(router.state.location.pathname).toBe("/notes/42");
    press("toolbar", 1, -1);
    await settle();
    expect(router.state.location.pathname).toBe("/notes");
  });
});
