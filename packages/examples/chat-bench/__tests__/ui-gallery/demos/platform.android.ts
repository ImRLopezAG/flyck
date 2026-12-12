// The Android-only examples of the docs; the bundler picks this file on Android.
import type { ComponentType } from "react";
import { FloatingActionButtonDemo } from "./floating-action-button.android";
import { MaterialThemeDemo } from "./material-theme.android";
import { RadioButtonDemo } from "./radio-button.android";
import { SnackbarDemo } from "./snackbar.android";
import { SplitButtonLayoutDemo } from "./split-button-layout.android";
import { SurfaceDemo } from "./surface.android";
import { TooltipDemo } from "./tooltip.android";

// badge, card, chip, overlay
import { BadgeDemo } from "./badge.android";
import { CardDemo } from "./card.android";
import { ChipDemo } from "./chip.android";

// button group, toggle button, collapsible
import { ToggleButtonDemo } from "./toggle-button.android";

// carousel
import { CarouselDemo } from "./carousel.android";

// checkbox, radio group
import { CheckboxDemo } from "./checkbox.android";

export const platformDemos: Record<string, ComponentType> = {
  "floating-action-button": FloatingActionButtonDemo,
  "material-theme": MaterialThemeDemo,
  "radio-button": RadioButtonDemo,
  snackbar: SnackbarDemo,
  "split-button-layout": SplitButtonLayoutDemo,
  surface: SurfaceDemo,
  tooltip: TooltipDemo,

  // badge, card, chip, overlay
  badge: BadgeDemo,
  card: CardDemo,
  chip: ChipDemo,

  // button group, toggle button, collapsible
  "toggle-button": ToggleButtonDemo,

  // carousel
  carousel: CarouselDemo,

  // checkbox, radio group
  checkbox: CheckboxDemo,
};
