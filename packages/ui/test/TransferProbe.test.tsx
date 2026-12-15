import "./register";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it } from "vite-plus/test";
import { renderedNativeViews } from "./stubs/nitro-ui-renderer";
import { Label } from "../src/index";
import { TransferProbe } from "./TransferProbe";

it("copies the draggable sample by shortcut and accepts dropped text without executing it", () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<TransferProbe />);
  });
  const regions = renderedNativeViews.filter(({ name }) => name === "FlyckInputRegion");
  const source = regions.at(-2)!.props;
  const inbox = regions.at(-1)!.props as {
    onHoverChange: (over: boolean) => void;
    onShortcut: (index: number) => void;
    onDropText: (text: string) => void;
  };
  const content = () => tree.root.findAllByType(Label).map((node) => node.props.title);
  act(() => inbox.onHoverChange(true));
  expect(content()).toContain("Inbox · Drop text here");
  act(() => inbox.onShortcut(0));
  expect(content().filter((text) => text === source.dragText)).toHaveLength(2);
  act(() => inbox.onDropText("flyck://notes/42"));
  expect(content()).toContain("flyck://notes/42");
  act(() => tree.unmount());
});
