import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Platform } from "nitro-ui-core";
import { renderedNativeViews, renderedTaps, renderedViews } from "../test/stubs/nitro-ui-renderer";
import * as Android from "./android/index";
import * as Ios from "./ios/index";
import { ButtonGroup, Collapsible, ControlGroup, DisclosureGroup, ToggleButton } from "./index";

function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  renderedViews.length = 0;
  renderedTaps.length = 0;
  return renderToString(element);
}

const native = (name: string) => renderedNativeViews.find((rendered) => rendered.name === name)!;

afterEach(() => {
  Platform.OS = "ios";
});

describe("shared names", () => {
  it("aliases are the same component, and the platform entries keep their names", () => {
    expect(ControlGroup).toBe(ButtonGroup);
    expect(DisclosureGroup).toBe(Collapsible);
    expect(Ios.ControlGroup).toBe(ButtonGroup);
    expect(Ios.DisclosureGroup).toBe(Collapsible);
    expect(Android.ToggleButton).toBe(ToggleButton);
  });
});

describe("ButtonGroup", () => {
  it("is ControlGroup's rounded platter on iOS and a spaced row on Android", () => {
    draw(<ButtonGroup>buttons</ButtonGroup>);
    expect(renderedViews[0]).toMatchObject({
      layout: { flexDirection: "row", padding: 4 },
      style: { cornerRadius: 12 },
    });
    Platform.OS = "android";
    draw(<ButtonGroup>buttons</ButtonGroup>);
    expect(renderedViews[0]).toMatchObject({ layout: { flexDirection: "row", gap: 8 } });
    expect(renderedViews[0]!.style).toBeUndefined();
  });
});

describe("ToggleButton", () => {
  it("is a button-style Toggle on iOS: plain while off, tinted while on, and flips on press", () => {
    const onChange = vi.fn();
    draw(<ToggleButton title="Bold" icon="bold" checked={false} onChange={onChange} />);
    const button = native("FlyckButton");
    expect(button.props).toMatchObject({ title: "Bold", icon: "bold", variant: "plain" });
    (button.props.onPress as () => void)();
    expect(onChange).toHaveBeenCalledWith(true);
    draw(<ToggleButton title="Bold" checked onChange={onChange} />);
    expect(native("FlyckButton").props).toMatchObject({ variant: "tinted" });
  });

  it("is a checkable MaterialButton on Android, with per-platform icons", () => {
    Platform.OS = "android";
    const onChange = vi.fn();
    draw(<ToggleButton title="Bold" icon="bold" android={{ icon: "format_bold" }} checked onChange={onChange} />);
    const toggle = native("FlyckAndroidToggleButton");
    expect(toggle.props).toMatchObject({ title: "Bold", icon: "format_bold", checked: true });
    (toggle.props.onChange as (checked: boolean) => void)(false);
    expect(onChange).toHaveBeenCalledWith(false);
  });
});

describe("Collapsible", () => {
  it("keeps its own state without `expanded`, starting closed", () => {
    expect(draw(<Collapsible title="More">hidden-child</Collapsible>)).not.toContain("hidden-child");
    expect(
      draw(
        <Collapsible title="More" expanded>
          shown-child
        </Collapsible>,
      ),
    ).toContain("shown-child");
  });

  it("is a native disclosure row on iOS that reports the next state", () => {
    const onExpandedChange = vi.fn();
    draw(<Collapsible title="Advanced" expanded={false} onExpandedChange={onExpandedChange} />);
    const row = native("FlyckIosDisclosure");
    expect(row.props).toMatchObject({ title: "Advanced", expanded: false });
    (row.props.onToggle as (expanded: boolean) => void)(true);
    expect(onExpandedChange).toHaveBeenCalledWith(true);
  });

  it("is an expandable row with an expand icon on Android", () => {
    Platform.OS = "android";
    const onExpandedChange = vi.fn();
    const html = draw(
      <Collapsible title="Advanced" expanded onExpandedChange={onExpandedChange}>
        content
      </Collapsible>,
    );
    expect(html).toContain("Advanced");
    expect(html).toContain("content");
    expect(renderedNativeViews.some((view) => view.name === "FlyckIosDisclosure")).toBe(false);
    renderedTaps[0]!.onTap!();
    expect(onExpandedChange).toHaveBeenCalledWith(false);
  });
});
