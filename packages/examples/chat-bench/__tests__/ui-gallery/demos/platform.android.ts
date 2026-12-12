// The Android-only examples of the docs; the bundler picks this file on Android.
import type { ComponentType } from "react";
import { CarouselDemo } from "./carousel.android";
import { CheckboxDemo } from "./checkbox.android";
import { FloatingActionButtonDemo } from "./floating-action-button.android";
import { MaterialThemeDemo } from "./material-theme.android";
import { RadioButtonDemo } from "./radio-button.android";
import { SnackbarDemo } from "./snackbar.android";
import { SplitButtonLayoutDemo } from "./split-button-layout.android";
import { SurfaceDemo } from "./surface.android";
import { ToggleButtonDemo } from "./toggle-button.android";
import { TooltipDemo } from "./tooltip.android";

export const platformDemos: Record<string, ComponentType> = {
  carousel: CarouselDemo,
  checkbox: CheckboxDemo,
  "floating-action-button": FloatingActionButtonDemo,
  "material-theme": MaterialThemeDemo,
  "radio-button": RadioButtonDemo,
  snackbar: SnackbarDemo,
  "split-button-layout": SplitButtonLayoutDemo,
  surface: SurfaceDemo,
  "toggle-button": ToggleButtonDemo,
  tooltip: TooltipDemo,
};
