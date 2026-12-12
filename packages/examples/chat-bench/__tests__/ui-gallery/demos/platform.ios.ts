// The iOS-only examples of the docs; the bundler picks this file on iOS.
import type { ComponentType } from "react";
import { ColorPickerDemo } from "./color-picker.ios";
import { GaugeDemo } from "./gauge.ios";
import { PopoverDemo } from "./popover.ios";

// badge, card, chip, overlay

// button group, toggle button, collapsible
import { ControlGroupDemo } from "./control-group.ios";
import { DisclosureGroupDemo } from "./disclosure-group.ios";

export const platformDemos: Record<string, ComponentType> = {
  "color-picker": ColorPickerDemo,
  gauge: GaugeDemo,
  popover: PopoverDemo,

  // badge, card, chip, overlay

  // button group, toggle button, collapsible
  "control-group": ControlGroupDemo,
  "disclosure-group": DisclosureGroupDemo,
};
