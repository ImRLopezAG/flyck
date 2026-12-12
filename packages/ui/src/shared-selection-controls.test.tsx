import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Platform } from "nitro-ui-core";
import { renderedNativeViews, renderedTaps } from "../test/stubs/nitro-ui-renderer";
import * as Android from "./android/index";
import { Checkbox, RadioGroup } from "./index";

function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  renderedTaps.length = 0;
  return renderToString(element);
}

const natives = (name: string) => renderedNativeViews.filter((rendered) => rendered.name === name);

afterEach(() => {
  Platform.OS = "ios";
});

describe("Checkbox", () => {
  it("@flyck/ui/android's Checkbox is the shared one", () => {
    expect(Android.Checkbox).toBe(Checkbox);
  });

  it("is a row with a checkmark on iOS while checked, and flips when tapped", () => {
    const onChange = vi.fn();
    const checked = draw(<Checkbox label="Send me news" checked onChange={onChange} />);
    expect(checked).toContain("Send me news");
    expect(natives("FlyckIcon").some((icon) => icon.props.name === "checkmark")).toBe(true);
    const row = natives("FlyckRow")[0]!;
    expect(row.props).toMatchObject({ accessibilityLabel: "Send me news", accessibilityState: "checked" });
    (row.props.onPress as () => void)();
    expect(onChange).toHaveBeenCalledWith(false);
    draw(<Checkbox label="Send me news" checked={false} />);
    expect(natives("FlyckIcon").some((icon) => icon.props.name === "checkmark")).toBe(false);
  });

  it("can't be tapped on iOS while disabled", () => {
    draw(<Checkbox label="Unavailable" checked={false} disabled />);
    expect(natives("FlyckRow")[0]!.props.pressable).toBe(false);
  });

  it("is a completion circle on iOS without a label", () => {
    const onChange = vi.fn();
    draw(<Checkbox checked={false} onChange={onChange} />);
    const button = natives("FlyckButton")[0]!;
    expect(button.props).toMatchObject({ icon: "circle", iconOnly: true, title: "Unchecked" });
    (button.props.onPress as () => void)();
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("is a MaterialCheckBox on Android", () => {
    Platform.OS = "android";
    const onChange = vi.fn();
    draw(<Checkbox label="Terms" checked onChange={onChange} />);
    const box = natives("FlyckAndroidCheckbox")[0]!;
    expect(box.props).toMatchObject({ label: "Terms", checked: true, disabled: false });
    (box.props.onChange as (checked: boolean) => void)(false);
    expect(onChange).toHaveBeenCalledWith(false);
  });
});

describe("RadioGroup", () => {
  const plans = ["Monthly", "Yearly", "Lifetime"];

  it("is an inline picker on iOS: a section with a checkmark on the chosen row", () => {
    const onChange = vi.fn();
    const html = draw(<RadioGroup title="Plan" options={plans} selectedIndex={1} onChange={onChange} />);
    expect(html).toContain("Plan");
    const rows = natives("FlyckRow");
    // VoiceOver reads each row as its option, and the chosen one as selected.
    expect(rows.map((row) => [row.props.accessibilityLabel, row.props.accessibilityState])).toEqual([
      ["Monthly", ""],
      ["Yearly", "selected"],
      ["Lifetime", ""],
    ]);
    (rows[2]!.props.onPress as () => void)();
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it("is a column of MaterialRadioButtons on Android", () => {
    Platform.OS = "android";
    const onChange = vi.fn();
    draw(<RadioGroup options={plans} selectedIndex={0} onChange={onChange} />);
    const buttons = natives("FlyckAndroidRadioButton");
    expect(buttons.map((button) => [button.props.label, button.props.selected])).toEqual([
      ["Monthly", true],
      ["Yearly", false],
      ["Lifetime", false],
    ]);
    (buttons[1]!.props.onPress as () => void)();
    expect(onChange).toHaveBeenCalledWith(1);
  });
});
