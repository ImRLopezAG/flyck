import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { renderedNativeViews, renderedTexts, renderedViews } from "../../test/stubs/nitro-ui-renderer";
import { Icon, ListItem, ProgressView, ScrollView, SwipeActions, TextField } from "./index";
import * as ios from "./ios/index";

function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  renderedTexts.length = 0;
  renderedViews.length = 0;
  return renderToString(element);
}

const view = (name: string) => renderedNativeViews.find((rendered) => rendered.name === name)!;
const views = (name: string) => renderedNativeViews.filter((rendered) => rendered.name === name);

describe("SwipeActions", () => {
  it("is one component for both platforms, no longer an iOS-only one", () => {
    expect("SwipeActions" in ios).toBe(false);
  });

  it("sends each side's actions and runs the one the native row reports", () => {
    const flag = vi.fn();
    const remove = vi.fn();
    const read = vi.fn();
    draw(
      <SwipeActions
        trailing={[
          { title: "Delete", icon: { ios: "trash", android: "ic_delete" }, destructive: true, onPress: remove },
          { title: "Flag", color: "#FF9500", onPress: flag },
        ]}
        leading={[{ title: "Read", icon: "envelope.open", onPress: read }]}
      >
        row
      </SwipeActions>,
    );
    const row = view("NitroRouterSwipeActions");
    expect(row.props.trailing).toMatchObject([
      { title: "Delete", destructive: true, color: -1 },
      { title: "Flag", destructive: undefined },
    ]);
    expect(row.props.leading).toMatchObject([{ title: "Read", icon: "envelope.open" }]);
    expect(row.props.fullSwipe).toBe(true);
    const run = row.props.onAction as (edge: string, index: number) => void;
    run("trailing", 0);
    run("trailing", 1);
    run("leading", 0);
    expect(remove).toHaveBeenCalledOnce();
    expect(flag).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledOnce();
  });

  it("turns full swipe off when asked", () => {
    draw(<SwipeActions trailing={[]} fullSwipe={false} />);
    expect(view("NitroRouterSwipeActions").props.fullSwipe).toBe(false);
  });
});

describe("ListItem", () => {
  it("limits lines, weights and dims its title, and strikes it through", () => {
    draw(
      <ListItem
        title="Buy milk"
        subtitle="Tomorrow"
        titleLines={1}
        subtitleLines={2}
        titleWeight="semibold"
        dimmed
        strikethrough
      />,
    );
    const [title, subtitle] = renderedTexts;
    expect(title).toMatchObject({
      numberOfLines: 1,
      ellipsizeMode: "tail",
      fontWeight: "semibold",
      strikethrough: true,
    });
    expect(subtitle).toMatchObject({ numberOfLines: 2 });
  });

  it("colours its icon, and takes a leading view in its place", () => {
    draw(<ListItem title="Done" icon="checkmark.circle.fill" iconColor="#FF0000" />);
    expect(view("NitroRouterIcon").props.tintColor).not.toBe(-1);
    draw(<ListItem title="Ada" icon="person" leading={<Icon icon="star" />} />);
    expect(views("NitroRouterIcon").map((icon) => icon.props.name)).toEqual(["star"]);
  });

  it("reads as one element with its state for VoiceOver and TalkBack", () => {
    draw(<ListItem title="Buy milk" accessibilityState="checked" onPress={() => {}} />);
    expect(view("NitroRouterRow").props).toMatchObject({
      accessibilityLabel: "Buy milk",
      accessibilityState: "checked",
      pressable: true,
    });
  });

  it("keeps a row with a control in it as separate elements", () => {
    draw(<ListItem title="Wi-Fi" trailing={<Icon icon="wifi" />} onPress={() => {}} />);
    expect(view("NitroRouterRow").props.accessibilityLabel).toBe("");
  });

  it("hosts a field in place of its title", () => {
    draw(<ListItem title="New item" field={<TextField value="" placeholder="New item" />} />);
    expect(view("NitroRouterTextField")).toBeDefined();
    expect(renderedTexts).toHaveLength(0);
  });
});

describe("TextField", () => {
  it("passes autoFocus, font size and weight to the native field", () => {
    draw(<TextField value="" autoFocus fontSize={28} fontWeight="bold" />);
    expect(view("NitroRouterTextField").props).toMatchObject({ autoFocus: true, fontSize: 28, fontWeight: "bold" });
  });

  it("defaults them to the platform's own", () => {
    draw(<TextField value="" />);
    expect(view("NitroRouterTextField").props).toMatchObject({ autoFocus: false, fontSize: 0, fontWeight: "" });
  });
});

describe("ProgressView", () => {
  it("takes a colour over the theme's tint", () => {
    draw(<ProgressView color="#FF0000" />);
    expect(view("NitroRouterProgress").props.tintColor).not.toBe(-1);
  });
});

describe("Icon", () => {
  it("is decoration without a label and read with one", () => {
    draw(<Icon icon="star" />);
    expect(view("NitroRouterIcon").props.accessibilityLabel).toBe("");
    draw(<Icon icon="star" accessibilityLabel="Favourite" />);
    expect(view("NitroRouterIcon").props.accessibilityLabel).toBe("Favourite");
  });
});

describe("ScrollView", () => {
  it("has no refresh control without onRefresh", () => {
    draw(<ScrollView />);
    expect(views("NitroRouterRefresh")).toHaveLength(0);
  });

  it("wraps itself in the refresh control and reports a pull", () => {
    const onRefresh = vi.fn();
    draw(<ScrollView onRefresh={onRefresh} refreshing />);
    const control = view("NitroRouterRefresh");
    expect(control.props.refreshing).toBe(true);
    (control.props.onRefresh as () => void)();
    expect(onRefresh).toHaveBeenCalledOnce();
  });
});
