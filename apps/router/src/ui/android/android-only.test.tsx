import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { renderedNativeViews } from "../../../test/stubs/nitro-ui-renderer";
import {
  Badge,
  Card,
  Carousel,
  Checkbox,
  Chip,
  FloatingActionButton,
  MaterialTheme,
  RadioButton,
  SplitButtonLayout,
  Surface,
  ToggleButton,
  Tooltip,
} from "./index";

function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  return renderToString(element);
}

const view = (name: string) => renderedNativeViews.find((rendered) => rendered.name === name)!;

// The test renderer passes colours through unconverted.
describe("Android-only components", () => {
  it("Badge is a dot without text and a pill with it", () => {
    draw(<Badge />);
    expect(view("NitroRouterAndroidBadge").props).toMatchObject({ text: "", containerColor: -1 });
    draw(<Badge text={3} />);
    expect(view("NitroRouterAndroidBadge").props).toMatchObject({ text: "3" });
  });

  it("Card keeps Material's defaults without a theme and is pressable only with onPress", () => {
    draw(<Card>body</Card>);
    expect(view("NitroRouterAndroidCard").props).toMatchObject({
      variant: "elevated",
      containerColor: -1,
      shapeRadius: -1,
      pressable: false,
    });
    const onPress = vi.fn();
    draw(<Card variant="outlined" onPress={onPress} />);
    const card = view("NitroRouterAndroidCard");
    expect(card.props).toMatchObject({ variant: "outlined", pressable: true });
    (card.props.onPress as () => void)();
    expect(onPress).toHaveBeenCalled();
  });

  it("MaterialTheme colours and shapes apply to Card and Chip", () => {
    draw(
      <MaterialTheme colors={{ surface: "#FF0000", surfaceContainer: "#00FF00" }} shapes={{ small: 4, medium: 20 }}>
        <Card />
        <Chip label="Tag" />
      </MaterialTheme>,
    );
    expect(view("NitroRouterAndroidCard").props).toMatchObject({ containerColor: "#FF0000", shapeRadius: 20 });
    expect(view("NitroRouterAndroidChip").props).toMatchObject({ containerColor: "#00FF00", shapeRadius: 4 });
  });

  it("a nested MaterialTheme overrides only what it sets", () => {
    draw(
      <MaterialTheme colors={{ surface: "#FF0000" }} shapes={{ medium: 20 }}>
        <MaterialTheme shapes={{ medium: 8 }}>
          <Card />
        </MaterialTheme>
      </MaterialTheme>,
    );
    expect(view("NitroRouterAndroidCard").props).toMatchObject({ containerColor: "#FF0000", shapeRadius: 8 });
  });

  it("Chip passes its style, selection and close icon", () => {
    const onClose = vi.fn();
    draw(<Chip label="Filter" variant="filter" selected onClose={onClose} />);
    const chip = view("NitroRouterAndroidChip");
    expect(chip.props).toMatchObject({ text: "Filter", chipStyle: "filter", selected: true, closable: true });
    (chip.props.onClose as () => void)();
    expect(onClose).toHaveBeenCalled();
  });

  it("Checkbox, RadioButton and ToggleButton are controlled and report taps", () => {
    const onChange = vi.fn();
    draw(<Checkbox checked={false} label="Agree" onChange={onChange} />);
    expect(view("NitroRouterAndroidCheckbox").props).toMatchObject({ checked: false, label: "Agree" });
    (view("NitroRouterAndroidCheckbox").props.onChange as (checked: boolean) => void)(true);
    expect(onChange).toHaveBeenCalledWith(true);
    draw(<RadioButton selected label="One" />);
    expect(view("NitroRouterAndroidRadioButton").props).toMatchObject({ selected: true, label: "One" });
    draw(<ToggleButton title="Bold" checked />);
    expect(view("NitroRouterAndroidToggleButton").props).toMatchObject({ title: "Bold", checked: true });
  });

  it("FloatingActionButton, SplitButtonLayout, Tooltip, Surface and Carousel pass their props", () => {
    draw(<FloatingActionButton icon="ic_input_add" text="Compose" size="large" />);
    expect(view("NitroRouterAndroidFab").props).toMatchObject({ icon: "ic_input_add", text: "Compose", size: "large" });
    const onMenuSelect = vi.fn();
    draw(<SplitButtonLayout title="Save" menu={["Save as", "Export"]} onMenuSelect={onMenuSelect} />);
    const split = view("NitroRouterAndroidSplitButton");
    expect(split.props.menu).toEqual(["Save as", "Export"]);
    (split.props.onMenuSelect as (index: number) => void)(1);
    expect(onMenuSelect).toHaveBeenCalledWith(1);
    draw(<Tooltip text="Hint">anchor</Tooltip>);
    expect(view("NitroRouterAndroidTooltip").props).toMatchObject({ text: "Hint" });
    draw(<Surface radius={8} />);
    expect(view("NitroRouterAndroidCard").props).toMatchObject({ variant: "surface", shapeRadius: 8 });
    draw(<Carousel items={[{ title: "A", color: "#0000FF" }]} />);
    expect(view("NitroRouterAndroidCarousel").props).toMatchObject({
      items: [{ title: "A", color: "#0000FF", icon: "" }],
      strategy: "multiBrowse",
      itemWidth: 186,
    });
  });
});
