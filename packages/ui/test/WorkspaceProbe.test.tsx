import "./register";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";
import { Platform } from "nitro-ui-core";
import { Label } from "../src/index";
import { renderedNativeViews } from "./stubs/nitro-ui-renderer";
import { WorkspaceProbe } from "./WorkspaceProbe";

const windowRoot = {
  view: { getFrame: () => ({ width: 390, height: 700 }) },
  listeners: new Set<(size: { width: number; height: number }) => void>(),
  addOnSizeChangedListener(fn: (size: { width: number; height: number }) => void) {
    this.listeners.add(fn);
    return { remove: () => this.listeners.delete(fn) };
  },
};
vi.mock("nitro-ui-renderer", async (load) => ({
  ...(await load<typeof import("nitro-ui-renderer")>()),
  useRootContext: () => windowRoot,
}));

it.each(["ios", "android"] as const)("preserves dropped text and controlled selection on %s resize", (os) => {
  const original = Platform.OS;
  const resize = (width: number) =>
    act(() => {
      for (const listener of windowRoot.listeners) listener({ width, height: 700 });
    });
  const latest = (name: string) => renderedNativeViews.findLast((view) => view.name === name)!.props;
  const navigation = () => latest("FlyckAdaptiveNavigation");
  let tree!: ReactTestRenderer;
  try {
    Platform.OS = os;
    act(() => {
      tree = create(<WorkspaceProbe />);
    });
    expect(navigation().presentation).toBe("bar");
    const drop = latest("FlyckInputRegion").onDropText as (value: string) => void;
    act(() => drop("Draft"));
    resize(800);
    expect(navigation().presentation).toBe(os === "ios" ? "sidebar" : "rail");
    expect(tree.root.findAllByType(Label).map((node) => node.props.title)).toContain("Draft");
    const select = navigation().onSelect as (key: string) => void;
    act(() => select("help"));
    resize(390);
    expect(navigation()).toMatchObject({ presentation: "bar", selectedKey: "help" });
  } finally {
    act(() => tree?.unmount());
    Platform.OS = original;
  }
  expect(windowRoot.listeners.size).toBe(0);
});
