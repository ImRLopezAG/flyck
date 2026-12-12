// The iOS-only examples of the docs; the bundler picks this file on iOS.
import type { ComponentType } from "react";
import { ColorPickerDemo } from "./color-picker.ios";
import { ControlGroupDemo } from "./control-group.ios";
import { DisclosureGroupDemo } from "./disclosure-group.ios";
import { GaugeDemo } from "./gauge.ios";
import { OverlayDemo } from "./overlay.ios";
import { PopoverDemo } from "./popover.ios";

export const platformDemos: Record<string, ComponentType> = {
  "color-picker": ColorPickerDemo,
  "control-group": ControlGroupDemo,
  "disclosure-group": DisclosureGroupDemo,
  gauge: GaugeDemo,
  overlay: OverlayDemo,
  popover: PopoverDemo,
};
