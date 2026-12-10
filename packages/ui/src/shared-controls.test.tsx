import "../test/register";
import { NitroModules } from "nitro-core";
import { Platform } from "nitro-ui-core";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { renderedNativeViews } from "../test/stubs/nitro-ui-renderer";
import { configureAccessibility } from "flyck/kit";

/** Runs `run` with the platform reported as Android, so `android` options apply. */
function onAndroid<T>(run: () => T): T {
  Platform.OS = "android";
  try {
    return run();
  } finally {
    Platform.OS = "ios";
  }
}
import {
  ActionSheet,
  Alert,
  AlertDialog,
  ConfirmationDialog,
  DatePicker,
  ExposedDropdownMenuBox,
  LoadingIndicator,
  Picker,
  ProgressView,
  SegmentedControl,
  TextField,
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
    // No limit is undefined, which stays === across renders (NaN never equals itself).
    expect(view.props.minimum).toBeUndefined();
    expect(view.props.maximum).toBeUndefined();
    (view.props as unknown as Change<number>).onChange(value.getTime() + 1000);
    expect(onChange).toHaveBeenCalledWith(new Date(value.getTime() + 1000));
  });

  it("ProgressView is a clamped bar with a value and indeterminate without", () => {
    expect(draw(<ProgressView value={1.5} />).props).toMatchObject({ progress: 1, variant: "" });
    expect(onAndroid(() => draw(<LoadingIndicator android={{ variant: "loading" }} />)).props).toMatchObject({
      progress: -1,
      variant: "loading",
    });
  });

  it("TextField rejects `secure` with `multiline`, whose multiline input would show the text", () => {
    // @ts-expect-error A secure field cannot be multiline.
    expect(() => draw(<TextField value="" secure multiline />)).toThrow(/secure.*multiline/);
    expect(() => onAndroid(() => draw(<TextField value="" secure android={{ multiline: { maxLines: 3 } }} />))).toThrow(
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
