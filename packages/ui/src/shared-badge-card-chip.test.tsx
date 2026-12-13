import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Platform } from "nitro-ui-core";
import { renderedNativeViews, renderedTaps, renderedTexts, renderedViews } from "../test/stubs/nitro-ui-renderer";
import * as Android from "./android/index";
import * as Ios from "./ios/index";
import { Badge, Badged, BadgedBox, Card, Chip, Form, GroupBox, Overlay } from "./index";
import { MaterialTheme } from "./android/index";

function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  renderedViews.length = 0;
  renderedTexts.length = 0;
  renderedTaps.length = 0;
  return renderToString(element);
}

const natives = (name: string) => renderedNativeViews.filter((rendered) => rendered.name === name);
const native = (name: string) => natives(name)[0]!;

afterEach(() => {
  Platform.OS = "ios";
});

describe("shared names", () => {
  it("aliases are the same component, and the platform entries keep their names", () => {
    expect(BadgedBox).toBe(Badged);
    expect(GroupBox).toBe(Card);
    expect(Android.Badge).toBe(Badge);
    expect(Android.BadgedBox).toBe(Badged);
    expect(Ios.Overlay).toBe(Overlay);
    // @flyck/ui/android keeps its Material card and chip props at the top level.
    expect(Android.Card).not.toBe(Card);
    expect(Android.Chip).not.toBe(Chip);
  });
});

describe("Badge", () => {
  it("is a red capsule on iOS, a dot without text", () => {
    draw(<Badge />);
    expect(renderedNativeViews).toHaveLength(0);
    expect(renderedViews[0]).toMatchObject({ layout: { width: 10, height: 10 }, style: { cornerRadius: 5 } });
    draw(<Badge text={3} />);
    expect(renderedViews[0]).toMatchObject({ layout: { height: 18, minWidth: 18 }, style: { background: "#FF3B30" } });
    expect(renderToString(<Badge text="99+" />)).toContain("99+");
  });

  it("is a Material badge on Android with the same props", () => {
    Platform.OS = "android";
    draw(<Badge />);
    expect(native("FlyckAndroidBadge").props).toMatchObject({ text: "", layout: { width: 6, height: 6 } });
    draw(<Badge text={8} containerColor="#00FF00" />);
    expect(native("FlyckAndroidBadge").props).toMatchObject({ text: "8", containerColor: "#00FF00" });
  });

  it("Badged pins the badge over the top-trailing corner per platform", () => {
    draw(
      <Badged badge={<Badge text={1} />}>
        <Badge />
      </Badged>,
    );
    expect(renderedViews.find((view) => (view.layout as { position?: string })?.position === "absolute")).toMatchObject(
      { layout: { top: -7, right: -9 } },
    );
    Platform.OS = "android";
    draw(<BadgedBox badge={<Badge text={1} />} />);
    expect(renderedViews.find((view) => (view.layout as { position?: string })?.position === "absolute")).toMatchObject(
      { layout: { top: -4, right: -6 } },
    );
  });
});

describe("Card", () => {
  it("is a GroupBox on iOS: a titled, inset, rounded container that can be tapped", () => {
    const onPress = vi.fn();
    const html = draw(
      <Card title="Storage" onPress={onPress}>
        body
      </Card>,
    );
    expect(html).toContain("Storage");
    expect(renderedViews[0]).toMatchObject({ layout: { padding: 16 }, style: { cornerRadius: 8 } });
    expect(renderedTexts[0]).toMatchObject({ fontWeight: "semibold" });
    renderedTaps[0]!.onTap!();
    expect(onPress).toHaveBeenCalled();
  });

  it("takes the grouped card colour inside a Form on iOS, so it shows on the grouped background", () => {
    draw(<Card />);
    expect(renderedViews[0]).toMatchObject({ style: { background: "#F2F2F7" } });
    draw(
      <Form>
        <Card />
      </Form>,
    );
    expect(renderedViews.find((view) => (view.style as { cornerRadius?: number })?.cornerRadius === 8)).toMatchObject({
      style: { background: "#FFFFFF" },
    });
  });

  it("is a Material card on Android, with its style under `android`", () => {
    Platform.OS = "android";
    draw(
      <Card title="Storage" radius={20} android={{ variant: "outlined" }} ios={{ radius: 2 }}>
        body
      </Card>,
    );
    expect(native("FlyckAndroidCard").props).toMatchObject({
      variant: "outlined",
      shapeRadius: 20,
      layout: { padding: 16 },
    });
  });

  it("@flyck/ui/android's Card keeps its own props and no inset", () => {
    Platform.OS = "android";
    draw(<Android.Card variant="filled" />);
    expect(native("FlyckAndroidCard").props).toMatchObject({ variant: "filled", pressable: false });
    expect(native("FlyckAndroidCard").props.layout).toBeUndefined();
  });

  it("follows the MaterialTheme on Android", () => {
    Platform.OS = "android";
    draw(
      <MaterialTheme colors={{ surface: "#FF0000" }} shapes={{ medium: 24 }}>
        <Card />
      </MaterialTheme>,
    );
    expect(native("FlyckAndroidCard").props).toMatchObject({ containerColor: "#FF0000", shapeRadius: 24 });
  });
});

describe("Chip", () => {
  it("is a small capsule button on iOS, tinted with a checkmark while a filter is selected", () => {
    const onPress = vi.fn();
    draw(<Chip label="Unread" variant="filter" selected onPress={onPress} />);
    const button = native("FlyckButton");
    expect(button.props).toMatchObject({ title: "Unread", size: "small", variant: "tinted", icon: "checkmark" });
    draw(<Chip label="Unread" variant="filter" selected={false} />);
    expect(native("FlyckButton").props).toMatchObject({ variant: "bordered" });
  });

  it("adds an xmark button for onClose on iOS", () => {
    const onClose = vi.fn();
    draw(<Chip label="maya@example.com" variant="input" onClose={onClose} />);
    const [chip, close] = natives("FlyckButton");
    expect(chip!.props).toMatchObject({ title: "maya@example.com" });
    expect(close!.props).toMatchObject({ icon: "xmark.circle.fill", iconOnly: true, title: "Remove maya@example.com" });
  });

  it("is a Material chip on Android, with its colours under `android`", () => {
    Platform.OS = "android";
    const onClose = vi.fn();
    draw(<Chip label="Tag" variant="input" onClose={onClose} android={{ radius: 4, icon: "label" }} />);
    const chip = native("FlyckAndroidChip");
    expect(chip.props).toMatchObject({
      text: "Tag",
      chipStyle: "input",
      closable: true,
      shapeRadius: 4,
      icon: "label",
    });
    (chip.props.onClose as () => void)();
    expect(onClose).toHaveBeenCalled();
  });
});

describe("Overlay", () => {
  it("is the same layout on both platforms", () => {
    for (const os of ["ios", "android"] as const) {
      Platform.OS = os;
      draw(<Overlay alignment="bottomTrailing" overlay="badge" />);
      expect(
        renderedViews.find((view) => (view.layout as { position?: string })?.position === "absolute"),
      ).toMatchObject({ layout: { justifyContent: "flex-end", alignItems: "flex-end" } });
    }
  });
});
