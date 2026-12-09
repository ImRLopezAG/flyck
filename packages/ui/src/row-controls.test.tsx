import "../test/register";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { renderedNativeViews, renderedTexts, renderedViews } from "../test/stubs/nitro-ui-renderer";
import { Icon, ListItem, SwipeActions, TextField } from "./index";

function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  renderedTexts.length = 0;
  renderedViews.length = 0;
  return renderToString(element);
}

const view = (name: string) => renderedNativeViews.find((rendered) => rendered.name === name)!;
const views = (name: string) => renderedNativeViews.filter((rendered) => rendered.name === name);

describe("SwipeActions", () => {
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
    const row = view("FlyckSwipeActions");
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

  // A full swipe runs the first action without a tap; a destructive row must be able to opt out.
  it("turns full swipe off when asked", () => {
    draw(<SwipeActions trailing={[]} fullSwipe={false} />);
    expect(view("FlyckSwipeActions").props.fullSwipe).toBe(false);
  });
});

describe("ListItem", () => {
  it("colours its icon, and takes a leading view in its place", () => {
    draw(<ListItem title="Done" icon="checkmark.circle.fill" iconColor="#FF0000" />);
    expect(view("FlyckIcon").props.tintColor).not.toBe(-1);
    draw(<ListItem title="Ada" icon="person" leading={<Icon icon="star" />} />);
    expect(views("FlyckIcon").map((icon) => icon.props.name)).toEqual(["star"]);
  });

  it("treats leading={null} and leading={false} as no leading view: the icon shows, inline", () => {
    const plain = draw(<ListItem title="Ada" icon="person" />);
    expect(draw(<ListItem title="Ada" icon="person" leading={null} />)).toBe(plain);
    expect(draw(<ListItem title="Ada" icon="person" leading={false as never} />)).toBe(plain);
    expect(views("FlyckIcon").map((icon) => icon.props.name)).toEqual(["person"]);
  });

  it("reads as one element with its state for VoiceOver and TalkBack", () => {
    draw(<ListItem title="Buy milk" accessibilityState="checked" onPress={() => {}} />);
    expect(view("FlyckRow").props).toMatchObject({
      accessibilityLabel: "Buy milk",
      accessibilityState: "checked",
      pressable: true,
    });
  });

  it("keeps a row with a control in it as separate elements", () => {
    draw(<ListItem title="Wi-Fi" trailing={<Icon icon="wifi" />} onPress={() => {}} />);
    expect(view("FlyckRow").props.accessibilityLabel).toBe("");
  });

  it("hosts a field in place of its title", () => {
    draw(<ListItem title="New item" field={<TextField value="" placeholder="New item" />} />);
    expect(view("FlyckTextField")).toBeDefined();
    expect(renderedTexts).toHaveLength(0);
  });
});

describe("Icon", () => {
  it("is decoration without a label and read with one", () => {
    draw(<Icon icon="star" />);
    expect(view("FlyckIcon").props.accessibilityLabel).toBe("");
    draw(<Icon icon="star" accessibilityLabel="Favourite" />);
    expect(view("FlyckIcon").props.accessibilityLabel).toBe("Favourite");
  });
});
