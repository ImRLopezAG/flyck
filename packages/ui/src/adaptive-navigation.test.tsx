import { createContext, useContext, useEffect, useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Platform } from "nitro-ui-core";
import { AdaptivePanes, useAdaptiveLayout } from "./AdaptivePanes";
import {
  AdaptiveNavigation,
  resolveNavigationPresentation,
  NativeAdaptiveNavigation,
  type NativeAdaptiveNavigationProps,
} from "./AdaptiveNavigation";
import type { WindowFold } from "./specs/AdaptiveNavigation.nitro";

const accessibility = { reduceMotion: false, screenReader: false, fontScale: 1 };
vi.mock("flyck/kit", async (load) => ({
  ...(await load<typeof import("flyck/kit")>()),
  useAccessibility: () => accessibility,
}));

type Size = { width: number; height: number };
function windowRoot(width: number, height: number) {
  const listeners = new Set<(size: Size) => void>();
  return {
    view: { getFrame: () => ({ width, height }) },
    listeners,
    addOnSizeChangedListener(fn: (size: Size) => void) {
      listeners.add(fn);
      return { remove: () => listeners.delete(fn) };
    },
    resize(w: number, h: number) {
      width = w;
      height = h;
      for (const fn of listeners) fn({ width, height });
    },
  };
}
const Root = createContext(windowRoot(1024, 768));
vi.mock("nitro-ui-renderer", async (load) => ({
  ...(await load<typeof import("nitro-ui-renderer")>()),
  useRootContext: () => useContext(Root),
}));

// The native posture observer, which the tests drive by hand.
const posture = {
  folds: [] as WindowFold[],
  listener: undefined as ((folds: WindowFold[]) => void) | undefined,
  observe: vi.fn((listener: (folds: WindowFold[]) => void) => {
    posture.listener = listener;
  }),
  stop: vi.fn(() => {
    posture.listener = undefined;
  }),
  emit(folds: WindowFold[]) {
    posture.folds = folds;
    posture.listener?.(folds);
  },
};
vi.mock("./base/hybrid", async (load) => ({
  ...(await load<typeof import("./base/hybrid")>()),
  loadHybrid: () => posture,
  create: () => ({}),
}));

afterEach(() => {
  vi.clearAllMocks();
  posture.folds = [];
  posture.listener = undefined;
  Platform.OS = "ios";
  accessibility.fontScale = 1;
});

const hinge = (state: WindowFold["state"], orientation: WindowFold["orientation"] = "vertical"): WindowFold =>
  orientation === "vertical"
    ? { x: 400, y: 0, width: 20, height: 800, orientation, state, separating: false }
    : { x: 0, y: 380, width: 820, height: 0, orientation, state, separating: false };

const destinations = [
  { key: "inbox", title: "Inbox", icon: "tray" },
  { key: "sent", title: "Sent", icon: "paperplane" },
  { key: "drafts", title: "Drafts", badge: "3" },
];

const navigationOf = (tree: ReactTestRenderer): NativeAdaptiveNavigationProps =>
  tree.root.findByType(NativeAdaptiveNavigation).props as NativeAdaptiveNavigationProps;

describe("resolveNavigationPresentation", () => {
  it("picks sidebar, rail or bar from width, font scale, posture and destination count", () => {
    const at = (width: number, extra: Partial<{ fontScale: number; posture: "flat" | "book" | "tabletop" }> = {}) => ({
      width,
      fontScale: 1,
      posture: "flat" as const,
      ...extra,
    });
    expect(resolveNavigationPresentation(at(1024), "ios", 4)).toBe("sidebar");
    expect(resolveNavigationPresentation(at(500), "ios", 4)).toBe("bar");
    expect(resolveNavigationPresentation(at(1024, { fontScale: 2 }), "ios", 4)).toBe("bar");
    expect(resolveNavigationPresentation(at(700), "android", 4)).toBe("rail");
    expect(resolveNavigationPresentation(at(1000), "android", 4)).toBe("sidebar");
    expect(resolveNavigationPresentation(at(400), "android", 4)).toBe("bar");
    expect(resolveNavigationPresentation(at(400, { posture: "book" }), "android", 4)).toBe("rail");
    // A list keeps all nine destinations accessible at either width.
    expect(resolveNavigationPresentation(at(700), "android", 9)).toBe("sidebar");
    expect(resolveNavigationPresentation(at(500), "android", 9)).toBe("sidebar");
  });
});

describe("AdaptiveNavigation", () => {
  it("keeps the selection and content mounted across resizes, and lets the app reject a pick", () => {
    const root = windowRoot(1024, 768);
    const onSelect = vi.fn();
    const mounts = vi.fn();
    function Detail() {
      useEffect(() => {
        mounts();
      }, []);
      return <>{"detail"}</>;
    }
    function App() {
      const [selected, setSelected] = useState("inbox");
      return (
        <AdaptiveNavigation
          destinations={destinations.map((destination) => ({ ...destination }))}
          selectedKey={selected}
          onSelect={(key) => {
            onSelect(key);
            if (key !== "drafts") setSelected(key);
          }}
          title="Mail"
        >
          <Detail />
        </AdaptiveNavigation>
      );
    }
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <Root value={root}>
          <App />
        </Root>,
      );
    });
    const first = navigationOf(tree);
    expect(first.presentation).toBe("sidebar");
    expect(first.selectedKey).toBe("inbox");
    expect(first.title).toBe("Mail");

    act(() => navigationOf(tree).onSelect("sent"));
    expect(navigationOf(tree).selectedKey).toBe("sent");
    // A rejected pick leaves the controlled key where it was.
    act(() => navigationOf(tree).onSelect("drafts"));
    expect(onSelect).toHaveBeenLastCalledWith("drafts");
    expect(navigationOf(tree).selectedKey).toBe("sent");

    act(() => root.resize(400, 800));
    expect(navigationOf(tree).presentation).toBe("bar");
    expect(navigationOf(tree).selectedKey).toBe("sent");
    act(() => root.resize(1180, 820));
    expect(navigationOf(tree).presentation).toBe("sidebar");
    // Rebuilt destinations keep their identity, and the content was never remounted.
    expect(navigationOf(tree).destinations).toBe(first.destinations);
    expect(navigationOf(tree).onSelect).toBe(first.onSelect);
    expect(mounts).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
    expect(root.listeners.size).toBe(0);
  });

  it("follows the Android posture into a rail on a half-opened book fold", () => {
    Platform.OS = "android";
    const root = windowRoot(430, 800);
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <Root value={root}>
          <AdaptiveNavigation destinations={destinations} selectedKey="inbox" onSelect={() => {}} />
        </Root>,
      );
    });
    expect(navigationOf(tree).presentation).toBe("bar");
    act(() => posture.emit([hinge("halfOpened")]));
    expect(navigationOf(tree).presentation).toBe("rail");
    act(() => posture.emit([]));
    expect(navigationOf(tree).presentation).toBe("bar");
    act(() => tree.unmount());
    expect(posture.stop).toHaveBeenCalled();
  });

  it("honours a forced presentation", () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <Root value={windowRoot(1024, 768)}>
          <AdaptiveNavigation destinations={destinations} selectedKey="" onSelect={() => {}} presentation="bar" />
        </Root>,
      );
    });
    expect(navigationOf(tree).presentation).toBe("bar");
    act(() => tree.unmount());
  });
});

describe("AdaptivePanes posture", () => {
  const paneLayouts = (tree: ReactTestRenderer) =>
    tree.root
      .findAll((node) => typeof node.props?.isUserInteractionEnabled === "boolean", { deep: false })
      .map((node) => [
        node.props.children === "list" ? "primary" : "detail",
        node.props.layout,
        node.props.isUserInteractionEnabled,
      ]);

  it("splits at the hinge in book and tabletop postures and reports them from useAdaptiveLayout", () => {
    const root = windowRoot(820, 800);
    const seen: string[] = [];
    function Probe() {
      const layout = useAdaptiveLayout();
      seen.push(`${layout.posture}:${layout.expanded}`);
      return null;
    }
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <Root value={root}>
          <Probe />
          <AdaptivePanes primary="list" detail="item" active="detail" />
        </Root>,
      );
    });
    expect(seen.at(-1)).toBe("flat:true");
    expect(paneLayouts(tree)[0]?.[1]).toMatchObject({ flex: 1 });

    act(() => posture.emit([hinge("halfOpened")]));
    expect(seen.at(-1)).toBe("book:true");
    expect(paneLayouts(tree)[0]?.[1]).toMatchObject({ width: 400, flexGrow: 0 });
    const container = tree.root.find((node) => node.props?.layout?.gap === 20);
    expect(container.props.layout.flexDirection).toBe("row");

    act(() => posture.emit([hinge("halfOpened", "horizontal")]));
    expect(seen.at(-1)).toBe("tabletop:true");
    expect(paneLayouts(tree)[0]?.[1]).toMatchObject({ height: 380 });
    expect(tree.root.find((node) => node.props?.layout?.flexDirection === "column").props.layout.gap).toBe(0);

    // A flat fold without a gap leaves one continuous screen.
    act(() => posture.emit([hinge("flat")]));
    expect(seen.at(-1)).toBe("flat:true");
    act(() => tree.unmount());
  });

  it("keeps the inactive pane mounted but collapsed and untouchable when asked", () => {
    const root = windowRoot(400, 800);
    let tree!: ReactTestRenderer;
    const render = (active: "primary" | "detail") => (
      <Root value={root}>
        <AdaptivePanes primary="list" detail="item" active={active} keepMounted />
      </Root>
    );
    act(() => {
      tree = create(render("detail"));
    });
    const [primary, detail] = paneLayouts(tree);
    expect(primary).toEqual(["primary", expect.objectContaining({ width: 0, position: "absolute" }), false]);
    expect(detail?.[2]).toBe(true);
    act(() => root.resize(1000, 800));
    expect(paneLayouts(tree).map((pane) => pane[2])).toEqual([true, true]);
    act(() => tree.unmount());
  });
});

it("reserves the rail before splitting content at a hinge and shares one posture subscription", () => {
  Platform.OS = "android";
  const root = windowRoot(820, 800);
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <Root value={root}>
        <AdaptiveNavigation destinations={destinations} selectedKey="inbox" onSelect={() => {}}>
          <AdaptivePanes primary="list" detail="item" active="detail" />
        </AdaptiveNavigation>
      </Root>,
    );
  });
  expect(posture.observe).toHaveBeenCalledOnce();
  act(() => posture.emit([hinge("halfOpened")]));
  const primary = () => tree.root.find((node) => node.props.children === "list").props.layout;
  expect(primary().width).toBe(400 - 80);
  act(() => root.resize(360, 800));
  expect(JSON.stringify(tree.toJSON())).not.toContain("list");
  act(() => tree.unmount());
  expect(posture.stop).toHaveBeenCalledOnce();
});

it("keeps every destination reachable when the requested bar is too small", () => {
  Platform.OS = "android";
  const items = Array.from({ length: 6 }, (_, i) => ({ key: String(i), title: String(i) }));
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <Root value={windowRoot(360, 700)}>
        <AdaptiveNavigation destinations={items} selectedKey="5" onSelect={() => {}} />
      </Root>,
    );
  });
  expect(navigationOf(tree)).toMatchObject({ presentation: "sidebar", selectedKey: "5", destinations: items });
  act(() => tree.unmount());
});
