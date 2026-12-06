import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { Platform } from "nitro-ui-core";
import { renderedNativeViews } from "../../test/stubs/nitro-ui-renderer";
import { Form, Icon, Label, ListItem, Pager, Section } from "./index";

/** Every stub View's props, so tests can find views by their layout. */
const drawnViews = vi.hoisted(
  () => [] as { layout?: { height?: number; paddingLeft?: number; paddingRight?: number } }[],
);
const insets = vi.hoisted(() => ({ top: 0, right: 0, bottom: 0, left: 0 }));
vi.mock("nitro-ui-renderer", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../test/stubs/nitro-ui-renderer")>();
  return {
    ...original,
    useSafeAreaInsets: () => insets,
    View: (props: Parameters<typeof original.View>[0] & { layout?: { height?: number } }) => {
      drawnViews.push(props);
      return original.View(props);
    },
  };
});

function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  drawnViews.length = 0;
  return renderToString(element);
}

describe("remaining shared components", () => {
  it("Icon takes the platform's name from `icon={{ ios, android }}`", () => {
    draw(<Icon icon={{ ios: "house", android: "ic_home" }} />);
    expect(renderedNativeViews.at(-1)).toMatchObject({
      name: "NitroRouterIcon",
      props: { name: "house", size: 24, tintColor: -1, layout: { width: 24, height: 24 } },
    });
    Platform.OS = "android";
    try {
      draw(<Icon icon={{ ios: "house", android: "ic_home" }} size={32} color={0xff0000ff} />);
      expect(renderedNativeViews.at(-1)!.props).toMatchObject({ name: "ic_home", size: 32, tintColor: 0xff0000ff });
    } finally {
      Platform.OS = "ios";
    }
  });

  it("Pager wraps each child in a full-size page and reports a settled swipe", () => {
    const onIndexChange = vi.fn();
    const html = draw(
      <Pager index={1} onIndexChange={onIndexChange}>
        <Label title="One" />
        <Label title="Two" />
      </Pager>,
    );
    const pager = renderedNativeViews.find((view) => view.name === "NitroRouterPager")!;
    expect(pager.props).toMatchObject({ index: 1, layout: { flexDirection: "row" } });
    expect(html.match(/<view/g)?.length).toBeGreaterThanOrEqual(2);
    (pager.props.onIndexChange as (index: number) => void)(0);
    expect(onIndexChange).toHaveBeenCalledWith(0);
  });

  it("Form keeps its rows inside the side safe area, as in landscape past the Dynamic Island", () => {
    Object.assign(insets, { left: 59, right: 47 });
    try {
      draw(<Form />);
      expect(drawnViews[0]!.layout).toMatchObject({ paddingLeft: 16 + 59, paddingRight: 16 + 47 });
    } finally {
      Object.assign(insets, { left: 0, right: 0 });
    }
  });

  it("Section puts a line between its rows on iOS, and a pressable ListItem is a native pressable row", () => {
    const onPress = vi.fn();
    const html = draw(
      <Form>
        <Section header="General" footer="Footer">
          <ListItem
            title="Wi-Fi"
            icon={{ ios: "wifi", android: "ic_wifi" }}
            trailing="On"
            onPress={onPress}
            disclosure
          />
          <ListItem title="Bluetooth" subtitle="Off" />
          <ListItem title="About" />
        </Section>
      </Form>,
    );
    expect(html).toContain("General");
    expect(html).toContain("Footer");
    expect(html).toContain("Bluetooth");
    expect(drawnViews.filter((view) => view.layout?.height === 1)).toHaveLength(2);
    const rows = renderedNativeViews.filter((view) => view.name === "NitroRouterRow");
    expect(rows.map((row) => row.props.pressable)).toEqual([true, false, false]);
    (rows[0]!.props.onPress as () => void)();
    expect(onPress).toHaveBeenCalledOnce();
    // The row icon and the disclosure chevron.
    const icons = renderedNativeViews.filter((view) => view.name === "NitroRouterIcon");
    expect(icons.map((icon) => icon.props.name)).toEqual(["wifi", "chevron.right"]);
  });

  it("Material lists have no lines between rows and no disclosure chevron", () => {
    Platform.OS = "android";
    try {
      draw(
        <Form>
          <Section header="General">
            <ListItem title="Wi-Fi" icon={{ ios: "wifi", android: "ic_wifi" }} onPress={() => {}} disclosure />
            <ListItem title="Bluetooth" subtitle="Off" />
          </Section>
        </Form>,
      );
      expect(drawnViews.filter((view) => view.layout?.height === 1)).toHaveLength(0);
      expect(
        renderedNativeViews.filter((view) => view.name === "NitroRouterIcon").map((icon) => icon.props.name),
      ).toEqual(["ic_wifi"]);
      // A two-line Material row is 72dp tall.
      const rows = renderedNativeViews.filter((view) => view.name === "NitroRouterRow");
      expect((rows[1]!.props.layout as { minHeight: number }).minHeight).toBe(72);
    } finally {
      Platform.OS = "ios";
    }
  });
});
