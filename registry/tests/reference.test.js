import { runInNewContext } from "node:vm";
import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { motionHosts } from "./motion";
import { compile } from "./compile";
import { colorsFor, palettes } from "../native/palette";

const fromUI = createRequire(new URL("../../packages/ui/package.json", import.meta.url));
const { createElement } = fromUI("react");
const { renderToStaticMarkup } = fromUI("react-dom/server");

// Independent sRGB expectations from /r/colors/neutral.json (see README).
const neutral = {
  light: {
    background: "#ffffff",
    card: "#ffffff",
    foreground: "#0a0a0a",
    primary: "#171717",
    primaryForeground: "#fafafa",
    border: "#e5e5e5",
    destructive: "#e7000b",
  },
  dark: {
    background: "#0a0a0a",
    card: "#171717",
    foreground: "#fafafa",
    primary: "#e5e5e5",
    primaryForeground: "#171717",
    border: "#ffffff1a",
    destructive: "#ff6467",
  },
};

test("all five scales resolve complete, distinct light and dark roles", () => {
  for (const mode of ["light", "dark"]) {
    const scales = Object.keys(palettes).map((name) => colorsFor(name, mode));
    expect(new Set(scales.map((c) => c.primary)).size).toBe(5);
    for (const { dark, ...roles } of scales) {
      expect(dark).toBe(mode === "dark");
      for (const value of Object.values(roles)) expect(value).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/);
    }
  }
});

// Run the two actual plugin outputs with native hosts replaced by a prop recorder.
// No layout engine, font rasterizer or device is involved.
function recorder(code, width, platform) {
  const nodes = [];
  function host(type) {
    return ({ children, field, ...props }) => {
      nodes.push({ type, ...props, text: typeof children === "string" ? children : undefined });
      return field ?? children ?? null;
    };
  }
  const modules = {
    flyck: { usePreventRemove() {} },
    "flyck/motion": motionHosts(createElement, host("view")),
    "flyck/kit": {
      AccessibleView: host("accessible"),
      useScaledFontSize: () => (n) => n,
      useAccessibility: () => ({}),
    },
    "nitro-ui-core": { Platform: { OS: platform } },
    "nitro-ui-renderer": {
      Text: host("text"),
      View: host("view"),
      ScrollViewContent: host("content"),
      useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
      useKeyboardInset: () => 0,
      useColorScheme: () => "light",
      TapGestureRecognizer: class {},
      LongPressGestureRecognizer: class {},
    },
    "@flyck/ui": {
      Icon: host("icon"),
      ...Object.fromEntries(
        [
          "Picker",
          "DatePicker",
          "Checkbox",
          "Slider",
          "RadioGroup",
          "SegmentedControl",
          "Menu",
          "ContextMenu",
          "Pager",
        ].map((name) => [name, host(name)]),
      ),
      ListItem: host("row"),
      ProgressView: host("progress"),
      TextField: host("input"),
      BottomSheet: host("sheet"),
      ScrollView: host("scroll"),
      List: ({ data, renderItem }) =>
        data.map((item, index) => createElement("div", { key: index }, renderItem({ item }))),
      useAdaptiveLayout: (pane = 320) => ({ width, height: 844, expanded: width >= pane * 2 }),
    },
    "@flyck/style": {
      registerStyleTable() {},
      Styled({ __c, __s, layout, style, ...props }) {
        return createElement(__c, {
          ...props,
          layout: { ...__s.native.layout, ...layout },
          style: { ...__s.native.style, ...style },
        });
      },
    },
  };
  const entry = {};
  runInNewContext(code, { require: (name) => modules[name] ?? fromUI(name), exports: entry });
  return (mode, palette) =>
    Object.fromEntries(
      entry.scenes.map((scene) => {
        nodes.length = 0;
        renderToStaticMarkup(createElement(entry.Fixture, { mode, scene, palette }));
        return [scene, JSON.parse(JSON.stringify(nodes))];
      }),
    );
}

for (const platform of ["ios", "android"]) {
  test(`${platform} compiled native props match New York reference metrics and each other`, async () => {
    const tw = await compile("tailwind", platform);
    const sx = await compile("stylex", platform);
    for (const palette of Object.keys(palettes)) {
      for (const mode of ["light", "dark"]) {
        const scenes = recorder(tw, 390, platform)(mode, palette);
        expect(scenes).toEqual(recorder(sx, 390, platform)(mode, palette));
        const colors = colorsFor(palette, mode);
        expect(scenes.selection.find((n) => n.type === "progress" && n.value === 0.72)?.color).toBe(colors.primary);
        expect(scenes.messages.find((n) => n.text === "Payment failed")?.color).toBe(colors.destructive);
        expect(scenes.report.find((n) => n.text === "Mon: 4")?.color).toBe(colors.foreground);
      }
    }
    for (const width of [390, 1024]) {
      for (const mode of ["light", "dark"]) {
        const colors = neutral[mode];
        const scenes = recorder(tw, width, platform)(mode);
        expect(scenes).toEqual(recorder(sx, width, platform)(mode));
        for (const tree of Object.values(scenes)) expect(tree[0].style.background).toBe(colors.background);
        expect(scenes.entry.filter((n) => n.text === "Status")).toHaveLength(platform === "android" ? 0 : 1);
        expect(scenes.entry.find((n) => n.type === "Picker")?.title).toBe("Status");
        const { controls, buttons, dialog, sheet, select, calendar, toast, sidebar } = scenes;
        expect(controls[1]).toMatchObject({
          layout: { gap: 24, paddingVertical: 24, borderWidth: 1 },
          style: { cornerRadius: 14, background: colors.card, borderColor: colors.border },
        });
        expect(controls).toContainEqual(
          expect.objectContaining({
            text: "Notifications",
            fontSize: 16,
            fontWeight: "semibold",
            color: colors.foreground,
          }),
        );
        expect(controls.find((n) => n.layout?.height === 18.4)).toMatchObject({
          layout: { width: 32, justifyContent: "flex-start" },
          animate: { backgroundColor: colors.primary },
        });
        expect(controls.some((n) => n.animate?.x === 14)).toBe(true);
        expect(controls.find((n) => n.layout?.top === 4)).toMatchObject({
          layout: { bottom: 4, borderWidth: 1 },
          style: { cornerRadius: 8, borderColor: colors.destructive },
        });
        expect(controls.find((n) => n.type === "input").fontSize).toBe(width < 768 ? 16 : 14);
        expect(buttons[3]).toMatchObject({
          layout: { minHeight: 36, paddingHorizontal: 16, gap: 8 },
          style: { cornerRadius: 8, background: colors.primary },
        });
        expect(buttons[4]).toMatchObject({ fontSize: 14, fontWeight: "medium", color: colors.primaryForeground });
        expect(buttons.filter((n) => n.style?.cornerRadius === 8).map((n) => n.layout.minHeight)).toEqual([
          36, 36, 36, 36, 36, 36, 24, 32, 40, 36, 36, 36,
        ]);
        expect(buttons.filter((n) => n.style?.opacity === 0.5)).toHaveLength(3);
        expect(dialog.find((n) => n.layout?.maxWidth === 512).style.cornerRadius).toBe(10);
        expect(sheet.some((n) => n.layout?.width === "75%")).toBe(true);
        expect(select.some((n) => n.accessibilityState === "selected")).toBe(true);
        expect(calendar.some((n) => n.text === "December 2026")).toBe(true);
        expect(toast[1].layout.padding).toBe(16);
        expect(sidebar.some((n) => n.text === "Inbox")).toBe(true);
        expect(scenes["data-table"].some((n) => n.text === "INV002")).toBe(true);
      }
    }
  });
}

import { PNG } from "pngjs";
import { compare } from "./compare.mjs";

test("PNG comparison detects one changed channel and rejects different sizes", () => {
  const frame = new PNG({ width: 2, height: 1 });
  frame.data.fill(255);
  const baseline = PNG.sync.write(frame);
  expect(compare(baseline, baseline).changed).toBe(0);
  frame.data[2] = 248;
  expect(compare(baseline, PNG.sync.write(frame))).toEqual({ pixels: 2, changed: 1, maxDelta: 7 });
  expect(() => compare(baseline, PNG.sync.write(new PNG({ width: 1, height: 1 })))).toThrow("dimensions");
});
