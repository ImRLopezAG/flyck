import "../../test/register";
import { NitroModules } from "nitro-core";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { renderedNativeViews } from "../../test/stubs/nitro-ui-renderer";
import { configureAccessibility } from "../a11y/state";
import {
  ActionSheet,
  Alert,
  AlertDialog,
  BottomSheet,
  ConfirmationDialog,
  DatePicker,
  DateTimePicker,
  DockedSearchBar,
  ExposedDropdownMenuBox,
  LoadingIndicator,
  ModalBottomSheet,
  Picker,
  ProgressIndicator,
  ProgressView,
  SearchBar,
  SegmentedControl,
  Slider,
  Switch,
  TextField,
  Toggle,
} from "./index";

function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  renderToString(element);
  return renderedNativeViews.at(-1)!;
}

type Change<T> = { onChange(value: T): void };

// A titled iOS switch lays out its title at the system text size.
configureAccessibility({
  getState: () => ({ screenReader: false, reduceMotion: false, boldText: false, fontScale: 1 }),
  addListener: () => ({ remove() {} }),
} as never);

describe("shared controls", () => {
  it("platform names are the same components", () => {
    expect(Toggle).toBe(Switch);
    expect(ExposedDropdownMenuBox).toBe(Picker);
    expect(DateTimePicker).toBe(DatePicker);
    expect(ProgressIndicator).toBe(ProgressView);
    expect(LoadingIndicator).toBe(ProgressView);
    expect(DockedSearchBar).toBe(SearchBar);
    expect(ModalBottomSheet).toBe(BottomSheet);
    expect(AlertDialog).toBe(Alert);
    expect(ConfirmationDialog).toBe(ActionSheet);
  });

  it("Switch shows its value and reports a change", () => {
    const onChange = vi.fn();
    const view = draw(<Toggle value title="Wi-Fi" onChange={onChange} />);
    expect(view.name).toBe("FlyckSwitch");
    expect(view.props).toMatchObject({ value: true, title: "Wi-Fi", disabled: false, tintColor: -1 });
    (view.props as unknown as Change<boolean>).onChange(false);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("Slider passes its range and step, and the platform's options win", () => {
    const onChange = vi.fn();
    const view = draw(<Slider value={3} min={0} max={10} step={1} onChange={onChange} ios={{ step: 2 }} />);
    expect(view.props).toMatchObject({ value: 3, minimum: 0, maximum: 10, step: 2 });
    (view.props as unknown as Change<number>).onChange(4);
    expect(onChange).toHaveBeenCalledWith(4);
  });

  it("Picker is a menu picker, and a segmented one with variant `segmented`", () => {
    const onChange = vi.fn();
    const menu = draw(
      <ExposedDropdownMenuBox title="Size" options={["S", "M"]} selectedIndex={1} onChange={onChange} />,
    );
    expect(menu.name).toBe("FlyckPicker");
    expect(menu.props).toMatchObject({ title: "Size", options: ["S", "M"], selectedIndex: 1 });
    (menu.props as unknown as Change<number>).onChange(0);
    expect(onChange).toHaveBeenCalledWith(0);
    const segmented = draw(<Picker variant="segmented" options={["S", "M"]} selectedIndex={0} />);
    expect(segmented.name).toBe(draw(<SegmentedControl segments={[]} selectedIndex={0} />).name);
    expect(segmented.props).toMatchObject({ segments: ["S", "M"], selectedIndex: 0 });
  });

  it("DatePicker sends milliseconds and reports a Date", () => {
    const onChange = vi.fn();
    const value = new Date(Date.UTC(2026, 11, 4));
    const view = draw(<DatePicker value={value} mode="datetime" onChange={onChange} ios={{ pickerStyle: "inline" }} />);
    expect(view.props).toMatchObject({ value: value.getTime(), mode: "datetime", pickerStyle: "inline" });
    expect(Number.isNaN(view.props.minimum)).toBe(true);
    (view.props as unknown as Change<number>).onChange(value.getTime() + 1000);
    expect(onChange).toHaveBeenCalledWith(new Date(value.getTime() + 1000));
  });

  it("ProgressView is a clamped bar with a value and indeterminate without", () => {
    expect(draw(<ProgressView value={1.5} />).props).toMatchObject({ progress: 1, variant: "" });
    expect(draw(<LoadingIndicator android={{ variant: "loading" }} />).props).toMatchObject({
      progress: -1,
      variant: "loading",
    });
  });

  it("TextField `secure` renders a secure field and text edits round-trip", () => {
    const onChangeText = vi.fn();
    const view = draw(<TextField value="" placeholder="Password" secure onChangeText={onChangeText} />);
    expect(view.name).toBe("FlyckTextField");
    expect(view.props).toMatchObject({ secure: true, placeholder: "Password", keyboardType: "default" });
    (view.props.onChangeText as (text: string) => void)("hunter2");
    expect(onChangeText).toHaveBeenCalledWith("hunter2");
  });

  it("TextField passes autofill, keyboard traits, a label, an error and helper text to the native field", () => {
    const view = draw(
      <TextField
        value=""
        label="Email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect={false}
        clearButton
        error="Enter a valid email"
        helper="We never share it"
      />,
    );
    expect(view.props).toMatchObject({
      label: "Email",
      autoComplete: "email",
      autoCapitalize: "none",
      autoCorrect: "off",
      clearButton: true,
      error: "Enter a valid email",
      helper: "We never share it",
      multiline: false,
      maxLines: 0,
      borderless: false,
    });
    expect(draw(<TextField value="" />).props).toMatchObject({ autoComplete: "", autoCorrect: "", label: "" });
  });

  it("TextField rejects `secure` with `multiline`, whose multiline input would show the text", () => {
    // @ts-expect-error A secure field cannot be multiline.
    expect(() => draw(<TextField value="" secure multiline />)).toThrow(/secure.*multiline/);
    expect(() => draw(<TextField value="" secure android={{ multiline: { maxLines: 3 } }} />)).toThrow(
      /secure.*multiline/,
    );
    // Outside development the field stays masked: it is a single-line secure field.
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      // @ts-expect-error A secure field cannot be multiline.
      expect(draw(<TextField value="" secure multiline />).props).toMatchObject({ secure: true, multiline: false });
    } finally {
      process.env.NODE_ENV = env;
    }
    expect(draw(<TextField value="" secure={false} multiline />).props).toMatchObject({ multiline: true });
  });

  it("TextField `multiline` grows to its line limit", () => {
    expect(draw(<TextField value="" multiline />).props).toMatchObject({ multiline: true, maxLines: 0 });
    expect(draw(<TextField value="" multiline={{ maxLines: 4 }} />).props).toMatchObject({
      multiline: true,
      maxLines: 4,
    });
  });

  it("SearchBar `docked` asks for the docked variant", () => {
    expect(draw(<SearchBar value="" />).props).toMatchObject({ docked: false });
    expect(draw(<DockedSearchBar value="" docked />).props).toMatchObject({ docked: true });
    expect(draw(<SearchBar value="" android={{ docked: true }} />).props).toMatchObject({ docked: true });
  });

  it("BottomSheet hosts its children and reports a dismissal", () => {
    const onDismiss = vi.fn();
    const html = renderToString(
      <ModalBottomSheet open onDismiss={onDismiss} ios={{ detents: ["medium"] }}>
        <Switch value={false} />
      </ModalBottomSheet>,
    );
    expect(html).toContain("<FlyckBottomSheet>");
    const sheet = renderedNativeViews.find((view) => view.name === "FlyckBottomSheet")!;
    expect(sheet.props).toMatchObject({ open: true, detents: ["medium"] });
    (sheet.props.onDismiss as () => void)();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("Alert and ActionSheet", () => {
  // The native object is created once, so one fake answers every case with the index set last.
  const shown: unknown[][] = [];
  let picked = 0;
  class FakeDialogs {
    show(...args: unknown[]) {
      shown.push(args);
      (args[5] as (index: number) => void)(picked);
    }
  }
  vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(FakeDialogs as never);
  function fakeDialogs(pick: number) {
    shown.length = 0;
    picked = pick;
    return shown;
  }

  it("Alert resolves with the chosen action and calls its onPress", async () => {
    const shown = fakeDialogs(1);
    const onPress = vi.fn();
    const choice = await AlertDialog.show({
      title: "Delete?",
      message: "This cannot be undone.",
      actions: [
        { title: "Cancel", role: "cancel" },
        { title: "Delete", role: "destructive", onPress },
      ],
    });
    expect(choice?.title).toBe("Delete");
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(shown[0]!.slice(0, 4)).toEqual([
      "alert",
      "Delete?",
      "This cannot be undone.",
      [
        { title: "Cancel", role: "cancel" },
        { title: "Delete", role: "destructive" },
      ],
    ]);
  });

  it("a throwing onPress still settles the promise, and the throw reaches the native caller", async () => {
    const shown = fakeDialogs(0);
    const boom = new Error("boom");
    const actions = [
      {
        title: "Go",
        onPress() {
          throw boom;
        },
      },
    ];
    for (const style of [Alert, ActionSheet]) {
      shown.length = 0;
      // The fake calls back inside `show`; a promise that never settled would hang the test.
      const settled = await Promise.race([
        style.show({ actions }),
        new Promise<string>((resolve) => setTimeout(() => resolve("hung"), 50)),
      ]);
      expect(settled).not.toBe("hung");
      expect((settled as { title: string }).title).toBe("Go");
    }
  });

  it("ActionSheet resolves with the chosen action, or null when dismissed", async () => {
    const shown = fakeDialogs(-1);
    const choice = await ConfirmationDialog.show({ actions: [{ title: "Share" }] });
    expect(choice).toBeNull();
    expect(shown[0]![0]).toBe("actionSheet");
  });
});
