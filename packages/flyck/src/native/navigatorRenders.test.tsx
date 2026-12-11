import "../../test/register";
import { act, createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

// The native navigators need the device; these stand-ins count renders and show no screens.
const counts = vi.hoisted(() => ({ container: 0, tabs: 0 }));
vi.mock("nitro-ui-navigation", () => {
  const navigator = (count?: () => void) => () => ({
    Navigator: () => {
      count?.();
      return null;
    },
    Screen: () => null,
  });
  return {
    NavigationContainer: ({ children }: { children?: ReactNode }) => {
      counts.container++;
      return children;
    },
    createBottomTabNavigator: navigator(() => counts.tabs++),
    createStackNavigator: navigator(),
    createSplitNavigator: navigator(),
    useNavigation: () => ({}),
    useRoute: () => ({ params: {} }),
  };
});

import { mountInert } from "../../test/inertRenderer";
import { NavigatorContext, RouterContext } from "../router/context";
import { createRouter, type AnyFlyck } from "../router/createRouter";
import { Matches } from "../router/Matches";
import { createRootRoute, createRoute } from "../router/route";
import { createRenderNavigator, createTabInputsReader, setDrawerNavigator } from "./navigators";

const settle = () => new Promise<void>((resolve) => setTimeout(() => resolve(), 10));

/** Two tabs under a tabs `__root`, each a stack, and a modal on the root stack. */
function tabsTree() {
  const root = createRootRoute({ navigator: "tabs" } as never);
  const feed = createRoute({ getParentRoute: () => root, path: "feed", navigator: "stack" } as never);
  const feedIndex = createRoute({ getParentRoute: () => feed, path: "/", component: () => "feed" });
  const post = createRoute({ getParentRoute: () => feed, path: "$postId", component: () => "post" });
  const notes = createRoute({ getParentRoute: () => root, path: "notes", navigator: "stack" } as never);
  const notesIndex = createRoute({ getParentRoute: () => notes, path: "/", component: () => "notes" });
  return root.addChildren([(feed as any).addChildren([feedIndex, post]), (notes as any).addChildren([notesIndex])]);
}

let unmount: (() => Promise<void>) | undefined;
afterEach(async () => {
  await unmount?.();
  unmount = undefined;
});

async function mount() {
  const router = createRouter({ routeTree: tabsTree(), initialHref: "/feed" } as never) as unknown as AnyFlyck;
  await settle();
  unmount = await mountInert(
    createElement(
      RouterContext.Provider,
      { value: router },
      createElement(NavigatorContext.Provider, { value: createRenderNavigator(router) }, createElement(Matches)),
    ),
  );
  counts.container = 0;
  counts.tabs = 0;
  return router;
}

// Before these tests, each case below also rendered the root container (1), and a native tab
// selection rendered the tab navigator twice: once for the focus change, once for the commit.
describe("navigator render counts", () => {
  it("a tab switch renders the tab navigator once and leaves the root container alone", async () => {
    const router = await mount();
    await act(async () => {
      await router.navigate({ to: "/notes" } as never);
    });
    expect(router.outlets.snapshot().focused).toBe("/notes");
    expect(counts).toEqual({ container: 0, tabs: 1 });
  });

  it("a push inside a tab renders the tab navigator once and leaves the root container alone", async () => {
    const router = await mount();
    await act(async () => {
      await router.navigate({ to: "/feed/$postId", params: { postId: "1" } } as never);
    });
    expect(counts).toEqual({ container: 0, tabs: 1 });
  });

  it("a native tab selection renders the tab navigator once", async () => {
    const router = await mount();
    await act(async () => {
      router.outlets.tabSelected("/notes");
    });
    await act(async () => {
      await settle();
    });
    expect(router.outlets.snapshot().focused).toBe("/notes");
    expect(counts).toEqual({ container: 0, tabs: 1 });
  });

  it("an invalidate still re-runs the tab options", async () => {
    const router = await mount();
    await act(async () => {
      await router.invalidate();
    });
    expect(counts.tabs).toBeGreaterThan(0);
  });
});

describe("drawer layouts", () => {
  const router = { routesById: { "/_menu": { options: { navigator: "drawer" } } }, navigators: {} } as never;
  const match = { routeId: "/_menu" } as never;
  afterEach(() => setDrawerNavigator(undefined));

  it("render the installed drawer navigator around the child route", () => {
    const Drawer = ({ children }: { layoutId: string; children: ReactNode }) => children;
    setDrawerNavigator(Drawer);
    const element = createRenderNavigator(router)(match, 1) as { type: unknown; props: { layoutId: string } };
    expect(element.type).toBe(Drawer);
    expect(element.props.layoutId).toBe("/_menu");
  });

  it("fail naming the layout when no drawer navigator is installed", () => {
    expect(() => createRenderNavigator(router)(match, 1)).toThrow(/\/_menu: navigator "drawer" needs the drawer/);
  });
});

describe("tab navigator inputs", () => {
  const entry = (matches?: unknown[]) => ({ matches }) as never;
  it("keeps its array across a focus change and changes on a commit or a push", () => {
    const a = [1];
    let snapshot = { focused: "x", outlets: { x: [entry(a)], y: [entry([2])] } };
    const read = createTabInputsReader({ snapshot: () => snapshot as never });
    const first = read();
    snapshot = { ...snapshot, focused: "y" };
    expect(read()).toBe(first);
    snapshot = { ...snapshot, outlets: { ...snapshot.outlets, x: [entry(a), entry()] } };
    expect(read()).not.toBe(first);
    const pushed = read();
    snapshot = { ...snapshot, outlets: { ...snapshot.outlets, x: [entry(a), entry([3])] } };
    expect(read()).not.toBe(pushed);
  });
});
