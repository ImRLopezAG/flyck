// The iOS-only examples of the docs; the bundler picks this file on iOS.
import type { ComponentType } from "react";
import { ColorPickerDemo } from "./color-picker.ios";
import { GaugeDemo } from "./gauge.ios";
import { PopoverDemo } from "./popover.ios";

export const platformDemos: Record<string, ComponentType> = {
  "color-picker": ColorPickerDemo,
  gauge: GaugeDemo,
  popover: PopoverDemo,
};
