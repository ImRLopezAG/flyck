// The iOS-only examples of the docs; the bundler picks this file on iOS.
import type { ComponentType } from "react";
import { ColorPickerDemo } from "./color-picker.ios";
import { GaugeDemo } from "./gauge.ios";
import { PopoverDemo } from "./popover.ios";

// badge, card, chip, overlay
import { OverlayDemo } from "./overlay.ios";

// button group, toggle button, collapsible

export const platformDemos: Record<string, ComponentType> = {
  "color-picker": ColorPickerDemo,
  gauge: GaugeDemo,
  popover: PopoverDemo,

  // badge, card, chip, overlay
  overlay: OverlayDemo,

  // button group, toggle button, collapsible
};
