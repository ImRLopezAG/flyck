// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { View } from "nitro-ui-renderer";
import {
  DatePicker,
  DateTimePicker,
  DockedSearchBar,
  ExposedDropdownMenuBox,
  LoadingIndicator,
  ModalBottomSheet,
  BottomSheet,
  Picker,
  ProgressIndicator,
  ProgressView,
  SearchBar,
  SegmentedButton,
  SegmentedControl,
  Slider,
  Switch,
  TextField,
  Toggle,
} from "@flyck/ui";
import { useState, type ComponentType } from "react";

// The shared native controls as Nitro views. The harness cannot touch the screen, so each
// round trip calls the callback the native control calls on a user change, then reads the
// native property back after React re-renders; real taps run on the simulator and emulator.

type Native = Record<string, unknown> & { getFrame(): { x: number; y: number; width: number; height: number } };
type AnyComponent = ComponentType<Record<string, unknown>>;
type Ref = { current: Native | null };
const refOf = () => ({ current: null }) as Ref;

async function framed(ref: Ref) {
  await waitFor(() => expect(ref.current?.getFrame().width ?? 0).toBeGreaterThan(0), { timeout: 5000 });
  return ref.current!.getFrame();
}

/** Renders `Component` with its value in React state, wired to its change callback. */
async function roundTrip<T>(
  Component: AnyComponent,
  initial: T,
  next: T,
  props: Record<string, unknown>,
  keys: { value: string; callback: string; native?: string; toNative?: (value: T) => unknown },
) {
  const ref = refOf();
  const seen: T[] = [];
  function Controlled() {
    const [value, setValue] = useState(initial);
    const change = (changed: T) => {
      seen.push(changed);
      setValue(changed);
    };
    const all = { ...props, [keys.value]: value, [keys.callback]: change, ref };
    return <Component {...all} />;
  }
  await render(<Controlled />);
  await framed(ref);
  const toNative = keys.toNative ?? ((value: T) => value);
  const native = keys.native ?? keys.value;
  expect(ref.current![native]).toEqual(toNative(initial));
  (ref.current![keys.callback] as (value: unknown) => void)(toNative(next));
  await waitFor(() => expect(ref.current![native]).toEqual(toNative(next)), { timeout: 3000 });
  expect(seen.length).toBe(1);
}

describe("shared controls", () => {
  const names: [string, AnyComponent, Record<string, unknown>][] = [
    ["Switch", Switch as unknown as AnyComponent, { value: true }],
    ["Toggle", Toggle as unknown as AnyComponent, { value: false }],
    ["Slider", Slider as unknown as AnyComponent, { value: 0.5 }],
    ["Picker", Picker as unknown as AnyComponent, { options: ["A", "B"], selectedIndex: 0 }],
    [
      "ExposedDropdownMenuBox",
      ExposedDropdownMenuBox as unknown as AnyComponent,
      { options: ["A", "B"], selectedIndex: 1 },
    ],
    [
      "segmented Picker",
      Picker as unknown as AnyComponent,
      { options: ["A", "B"], selectedIndex: 0, variant: "segmented" },
    ],
    ["SegmentedControl", SegmentedControl as unknown as AnyComponent, { segments: ["A", "B"], selectedIndex: 0 }],
    ["SegmentedButton", SegmentedButton as unknown as AnyComponent, { segments: ["A", "B"], selectedIndex: 1 }],
    ["DatePicker", DatePicker as unknown as AnyComponent, { value: new Date(2026, 11, 4) }],
    ["DateTimePicker", DateTimePicker as unknown as AnyComponent, { value: new Date(2026, 11, 4), mode: "datetime" }],
    ["ProgressView", ProgressView as unknown as AnyComponent, { value: 0.3 }],
    ["ProgressIndicator", ProgressIndicator as unknown as AnyComponent, {}],
    ["LoadingIndicator", LoadingIndicator as unknown as AnyComponent, { android: { variant: "loading" } }],
    ["TextField", TextField as unknown as AnyComponent, { value: "hi" }],
    ["SearchBar", SearchBar as unknown as AnyComponent, { value: "" }],
    ["DockedSearchBar", DockedSearchBar as unknown as AnyComponent, { value: "", docked: true }],
  ];
  for (const [name, Component, props] of names) {
    it(`${name} renders as a native view with a size from Yoga`, async () => {
      const ref = refOf();
      await render(
        <View layout={{ padding: 20, alignItems: "stretch" }}>
          <Component {...props} ref={ref} />
        </View>,
      );
      const frame = await framed(ref);
      expect(frame.height).toBeGreaterThan(1);
    });
  }

  it("BottomSheet and ModalBottomSheet render closed without taking space", async () => {
    for (const Sheet of [BottomSheet, ModalBottomSheet]) {
      const ref = refOf();
      const after = refOf();
      await render(
        <View layout={{ padding: 20 }}>
          <Sheet open={false} {...({ ref: ref } as object)}>
            <Switch value />
          </Sheet>
          <Switch value {...({ ref: after } as object)} />
        </View>,
      );
      const frame = await framed(after);
      expect(ref.current!.open).toBe(false);
      expect(frame.y).toBeCloseTo(20, 0);
    }
  });

  it("controlled changes round-trip through onChange", async () => {
    await roundTrip(Switch as unknown as AnyComponent, false, true, {}, { value: "value", callback: "onChange" });
    await roundTrip(
      Slider as unknown as AnyComponent,
      2,
      7,
      { min: 0, max: 10, step: 1 },
      { value: "value", callback: "onChange" },
    );
    await roundTrip(
      Picker as never,
      0,
      2,
      { options: ["S", "M", "L"] },
      { value: "selectedIndex", callback: "onChange" },
    );
    await roundTrip(
      SegmentedControl as never,
      0,
      1,
      { segments: ["Day", "Week"] },
      { value: "selectedIndex", callback: "onChange" },
    );
    await roundTrip(
      DatePicker as never,
      new Date(2026, 0, 1),
      new Date(2026, 5, 15),
      {},
      {
        value: "value",
        callback: "onChange",
        toNative: (date: Date) => date.getTime(),
      },
    );
    await roundTrip(
      TextField as unknown as AnyComponent,
      "",
      "typed",
      {},
      { value: "value", callback: "onChangeText" },
    );
  });

  it("TextField `secure` is a secure field, and SearchBar `docked` the docked variant", async () => {
    const secure = refOf();
    const docked = refOf();
    const full = refOf();
    await render(
      <View layout={{ padding: 20, alignItems: "stretch" }}>
        <TextField value="" secure {...({ ref: secure } as object)} />
        <SearchBar value="" docked {...({ ref: docked } as object)} />
        <SearchBar value="" {...({ ref: full } as object)} />
      </View>,
    );
    await framed(secure);
    expect(secure.current!.secure).toBe(true);
    const dockedFrame = await framed(docked);
    const fullFrame = await framed(full);
    expect(docked.current!.docked).toBe(true);
    expect(full.current!.docked).toBe(false);
    console.log(`[shared-controls] ${Platform.OS} search frames`, JSON.stringify({ dockedFrame, fullFrame }));
  });
});
