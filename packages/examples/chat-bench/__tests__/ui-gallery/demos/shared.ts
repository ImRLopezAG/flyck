// The examples on the component pages of the docs (apps/docs/content/docs/ui), by page slug.
// The docs show each file as the preview's code, and ui-gallery.harness.tsx captures what it renders.
import type { ComponentType } from "react";
import { ActionSheetDemo } from "./action-sheet";
import { AlertDemo } from "./alert";
import { BadgeDemo } from "./badge";
import { BottomSheetDemo } from "./bottom-sheet";
import { ButtonDemo } from "./button";
import { ButtonGroupDemo } from "./button-group";
import { CardDemo } from "./card";
import { CarouselDemo } from "./carousel";
import { CheckboxDemo } from "./checkbox";
import { ChipDemo } from "./chip";
import { CollapsibleDemo } from "./collapsible";
import { CollapsibleSectionDemo } from "./collapsible-section";
import { ContextMenuDemo } from "./context-menu";
import { DatePickerDemo } from "./date-picker";
import { DividerDemo } from "./divider";
import { FormDemo } from "./form";
import { IconDemo } from "./icon";
import { LabelDemo } from "./label";
import { ListDemo } from "./list";
import { ListItemDemo } from "./list-item";
import { MenuDemo } from "./menu";
import { OverlayDemo } from "./overlay";
import { PagerDemo } from "./pager";
import { PickerDemo } from "./picker";
import { ProgressViewDemo } from "./progress-view";
import { RadioGroupDemo } from "./radio-group";
import { ScrollViewDemo } from "./scroll-view";
import { SearchBarDemo } from "./search-bar";
import { SegmentedControlDemo } from "./segmented-control";
import { SegmentedRingDemo } from "./segmented-ring";
import { SliderDemo } from "./slider";
import { StacksDemo } from "./stacks";
import { SwipeActionsDemo } from "./swipe-actions";
import { SwitchDemo } from "./switch";
import { TextFieldDemo } from "./text-field";
import { ToastDemo } from "./toast";
import { ToggleButtonDemo } from "./toggle-button";

export const sharedDemos: Record<string, ComponentType> = {
  "action-sheet": ActionSheetDemo,
  alert: AlertDemo,
  badge: BadgeDemo,
  "bottom-sheet": BottomSheetDemo,
  button: ButtonDemo,
  "button-group": ButtonGroupDemo,
  card: CardDemo,
  carousel: CarouselDemo,
  checkbox: CheckboxDemo,
  chip: ChipDemo,
  collapsible: CollapsibleDemo,
  "collapsible-section": CollapsibleSectionDemo,
  "context-menu": ContextMenuDemo,
  "date-picker": DatePickerDemo,
  divider: DividerDemo,
  form: FormDemo,
  icon: IconDemo,
  label: LabelDemo,
  list: ListDemo,
  "list-item": ListItemDemo,
  menu: MenuDemo,
  overlay: OverlayDemo,
  pager: PagerDemo,
  picker: PickerDemo,
  "progress-view": ProgressViewDemo,
  "radio-group": RadioGroupDemo,
  "scroll-view": ScrollViewDemo,
  "search-bar": SearchBarDemo,
  "segmented-control": SegmentedControlDemo,
  "segmented-ring": SegmentedRingDemo,
  slider: SliderDemo,
  stacks: StacksDemo,
  "swipe-actions": SwipeActionsDemo,
  switch: SwitchDemo,
  "text-field": TextFieldDemo,
  toast: ToastDemo,
  "toggle-button": ToggleButtonDemo,
};
