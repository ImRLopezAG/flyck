import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";
import { renderedTaps } from "../test/stubs/nitro-ui-renderer";
import { deviceFeed } from "./deviceFeed";
import { Press } from "./inspectorUI";
import { DevtoolsOverlay } from "./overlay";
import { overlayVisible, setOverlayVisible } from "./overlayState";
const read = vi.hoisted(() => vi.fn());
vi.mock("flyck", () => ({ useRouterState: read }));
it("opens locally, inspects a match and follows the remote toggle without reading routes while closed", async () => {
  const state = {
    location: { pathname: "/chats/maya", href: "/chats/maya?secret=test" },
    matches: [{ id: "one", routeId: "/chats/$id", status: "success", params: { id: "maya" } }],
  };
  read.mockImplementation(({ select }) => select(state));
  renderedTaps.length = 0;
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<DevtoolsOverlay router={{} as never} />);
  });
  try {
    expect(read).not.toHaveBeenCalled();
    await act(async () => renderedTaps[0]!.onTap!());
    expect(overlayVisible()).toBe(true);
    expect(JSON.stringify(tree.toJSON())).not.toContain("secret");
    expect(JSON.stringify(tree.toJSON())).toContain("maya");
    const press = async (label: string) => act(async () => tree.root.findByProps({ label }).props.onTap());
    await press("Resize");
    expect(tree.root.findAllByType("view" as never)[0]!.props.layout.top).toBe(0);
    await press("Close");
    expect(overlayVisible()).toBe(false);
    await act(async () => setOverlayVisible(true));
    expect(JSON.stringify(tree.toJSON())).toContain("Flyck DevTools");
  } finally {
    await act(async () => tree.unmount());
    setOverlayVisible(false);
  }
});

it("opens each tool and dispatches native actions through the selected router", async () => {
  const router = { windowId: "sample", invalidate: vi.fn(), openUrl: vi.fn() };
  read.mockImplementation(({ select }) => select({ location: { pathname: "/chats" }, matches: [] }));
  let tree!: ReactTestRenderer;
  setOverlayVisible(true);
  await act(async () => {
    tree = create(<DevtoolsOverlay router={router as never} />);
  });
  async function press(label: string) {
    const item = tree.root.findAllByProps({ label }).at(-1)!;
    await act(async () => item.props.onTap());
  }
  try {
    for (const tool of [
      "Telemetry",
      "Accessibility",
      "Session",
      "Styles",
      "Routes",
      "Outlets",
      "Performance",
      "History",
      "Env",
      "Linking",
      "Actions",
    ]) {
      await press("Tools");
      await press(tool);
      expect(JSON.stringify(tree.toJSON())).toContain(tool);
      if (tool === "Linking") {
        await act(async () => tree.root.findByType("input" as never).props.onTextChanged({ text: "app://chats" }));
        await press("Open URL");
        expect(router.openUrl).toHaveBeenCalledWith("app://chats", { source: "link" });
      }
    }
    await press("Invalidate routes");
    expect(router.invalidate).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => tree.unmount());
    setOverlayVisible(false);
  }
});

it("expands and collapses native route rows without mutating the mounted text renderer", async () => {
  const router = { windowId: "main" } as never;
  read.mockImplementation(({ select }) => select({ location: { pathname: "/chats" }, matches: [] }));
  deviceFeed(router).catalog({ routes: [{ id: "/chats", files: { shared: "src/chats.tsx" } }] });
  setOverlayVisible(true);
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<DevtoolsOverlay router={router} />);
  });
  try {
    await act(async () => tree.root.findByProps({ label: "Routes" }).props.onTap());
    const row = tree.root.findAllByType(Press).at(-1)!;
    await act(async () => row.props.onTap());
    expect(JSON.stringify(tree.toJSON())).toContain("Details");
    await act(async () => row.props.onTap());
    expect(JSON.stringify(tree.toJSON())).not.toContain("Details");
  } finally {
    await act(async () => tree.unmount());
    setOverlayVisible(false);
  }
});
