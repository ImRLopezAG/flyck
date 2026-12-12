import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { Platform } from "nitro-ui-core";
import { renderedNativeViews } from "../../test/stubs/nitro-ui-renderer";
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

describe("Android-only components", () => {
  it("Badge is a dot without text and a pill with it", () => {
    // Badge is shared now; it is a Material badge when the app runs on Android.
    Platform.OS = "android";
    try {
      draw(<Badge />);
      expect(view("FlyckAndroidBadge").props).toMatchObject({ text: "", containerColor: -1 });
      draw(<Badge text={3} />);
      expect(view("FlyckAndroidBadge").props).toMatchObject({ text: "3" });
    } finally {
      Platform.OS = "ios";
    }
  });

  it("Card keeps Material's defaults without a theme and is pressable only with onPress", () => {
    draw(<Card>body</Card>);
    expect(view("FlyckAndroidCard").props).toMatchObject({
      variant: "elevated",
      containerColor: -1,
      shapeRadius: -1,
      pressable: false,
    });
    const onPress = vi.fn();
    draw(<Card variant="outlined" onPress={onPress} />);
    const card = view("FlyckAndroidCard");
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
    expect(view("FlyckAndroidCard").props).toMatchObject({ containerColor: "#FF0000", shapeRadius: 20 });
    expect(view("FlyckAndroidChip").props).toMatchObject({ containerColor: "#00FF00", shapeRadius: 4 });
  });

  it("a nested MaterialTheme overrides only what it sets", () => {
    draw(
      <MaterialTheme colors={{ surface: "#FF0000" }} shapes={{ medium: 20 }}>
        <MaterialTheme shapes={{ medium: 8 }}>
          <Card />
        </MaterialTheme>
      </MaterialTheme>,
    );
    expect(view("FlyckAndroidCard").props).toMatchObject({ containerColor: "#FF0000", shapeRadius: 8 });
  });

  it("Chip passes its style, selection and close icon", () => {
    const onClose = vi.fn();
    draw(<Chip label="Filter" variant="filter" selected onClose={onClose} />);
    const chip = view("FlyckAndroidChip");
    expect(chip.props).toMatchObject({ text: "Filter", chipStyle: "filter", selected: true, closable: true });
    (chip.props.onClose as () => void)();
    expect(onClose).toHaveBeenCalled();
  });
});
