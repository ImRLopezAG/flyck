// The examples on the component pages of the docs (apps/docs/content/docs/ui), by page slug.
// The docs show each file as the preview's code, and ui-gallery.harness.tsx captures what it renders.
import type { ComponentType } from "react";
import { ActionSheetDemo } from "./action-sheet";
import { AlertDemo } from "./alert";
import { BottomSheetDemo } from "./bottom-sheet";
import { ButtonDemo } from "./button";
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
import { PagerDemo } from "./pager";
import { PickerDemo } from "./picker";
import { ProgressViewDemo } from "./progress-view";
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

// badge, card, chip, overlay

// button group, toggle button, collapsible
import { ButtonGroupDemo } from "./button-group";
import { CollapsibleDemo } from "./collapsible";
import { ToggleButtonDemo } from "./toggle-button";

// carousel

// checkbox, radio group

export const sharedDemos: Record<string, ComponentType> = {
  "action-sheet": ActionSheetDemo,
  alert: AlertDemo,
  "bottom-sheet": BottomSheetDemo,
  button: ButtonDemo,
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
  pager: PagerDemo,
  picker: PickerDemo,
  "progress-view": ProgressViewDemo,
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

  // badge, card, chip, overlay

  // button group, toggle button, collapsible
  "button-group": ButtonGroupDemo,
  collapsible: CollapsibleDemo,
  "toggle-button": ToggleButtonDemo,

  // carousel

  // checkbox, radio group
};
