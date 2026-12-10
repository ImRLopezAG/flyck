import { Android, iOS, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/ControlButton";
export * from "#nitro/ControlContextMenu";
export * from "#nitro/ControlSegmented";
export * from "#nitro/ControlSwitch";
export * from "#nitro/ControlSlider";
export * from "#nitro/ControlPicker";
export * from "#nitro/ControlDatePicker";
export * from "#nitro/ControlProgress";
export * from "#nitro/ControlTextField";
export * from "#nitro/ControlSearchBar";
export * from "#nitro/ControlBottomSheet";
export * from "#nitro/ControlDialogs";
export * from "#nitro/ControlIcon";
export * from "#nitro/ControlPager";
export * from "#nitro/ControlRow";
export * from "#nitro/ControlSwipeActions";
export * from "#nitro/ControlRefresh";

/** One entry of a native menu. */
export interface ControlMenuAction {
  title: string;
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon?: string;
  destructive?: boolean;
  disabled?: boolean;
}

/**
 * A native button: a UIButton on iOS and a MaterialButton on Android. With `menu` entries it
 * opens them as a native menu instead of calling `onPress`.
 */
@iOS({ language: "swift", implementation: { className: "HybridControlButton" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlButton" } })
export declare class ControlButton extends View {
  public constructor();
  title: string;
  icon?: string;
  /** Hides the title, showing the icon alone. */
  iconOnly: boolean;
  /** `normal`, `destructive` or `cancel`. */
  role: string;
  /** `small`, `medium` or `large`. */
  size: string;
  /** The platform's button style: `plain`, `bordered`, `tinted`, `prominent`, `glass` on iOS; `filled`, `tonal`, `outlined`, `text` on Android. */
  variant: string;
  disabled: boolean;
  loading: boolean;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  menu: ControlMenuAction[];
  onPress?: () => void;
  /** Called on touch-down, before the press is released. */
  onPressIn?: () => void;
  /** Called when the menu opens. */
  onMenuOpen?: () => void;
  onMenuSelect?: (index: number) => void;
}

/** A view whose children open a native menu on long press. */
@iOS({ language: "swift", implementation: { className: "HybridControlContextMenu" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlContextMenu" } })
export declare class ControlContextMenu extends View {
  public constructor();
  menu: ControlMenuAction[];
  onMenuOpen?: () => void;
  onMenuSelect?: (index: number) => void;
}

/** A row of mutually exclusive segments: a UISegmentedControl or a MaterialButtonToggleGroup. */
@iOS({ language: "swift", implementation: { className: "HybridControlSegmented" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlSegmented" } })
export declare class ControlSegmented extends View {
  public constructor();
  segments: string[];
  selectedIndex: number;
  disabled: boolean;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  onChange?: (index: number) => void;
}

/** An on/off switch: a UISwitch or a MaterialSwitch. */
@iOS({ language: "swift", implementation: { className: "HybridControlSwitch" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlSwitch" } })
export declare class ControlSwitch extends View {
  public constructor();
  value: boolean;
  /** Read to accessibility. */
  title: string;
  disabled: boolean;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  onChange?: (value: boolean) => void;
}

/** A value picked along a track: a UISlider or a Material Slider. */
@iOS({ language: "swift", implementation: { className: "HybridControlSlider" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlSlider" } })
export declare class ControlSlider extends View {
  public constructor();
  value: number;
  minimum: number;
  maximum: number;
  /** The distance between allowed values; 0 for a continuous track. */
  step: number;
  disabled: boolean;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  onChange?: (value: number) => void;
}

/** One option out of a list, picked from a menu: a pop-up UIButton or an exposed dropdown menu. */
@iOS({ language: "swift", implementation: { className: "HybridControlPicker" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlPicker" } })
export declare class ControlPicker extends View {
  public constructor();
  /** The field's label on Android, read to accessibility on iOS. */
  title: string;
  options: string[];
  selectedIndex: number;
  disabled: boolean;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  onChange?: (index: number) => void;
}

/** A date or time: a compact UIDatePicker, or a field that opens Android's date and time dialogs. */
@iOS({ language: "swift", implementation: { className: "HybridControlDatePicker" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlDatePicker" } })
export declare class ControlDatePicker extends View {
  public constructor();
  /** Milliseconds since 1970. */
  value: number;
  /** `date`, `time` or `datetime`. */
  mode: string;
  /** The earliest and latest allowed values in milliseconds since 1970; undefined for none. */
  minimum?: number;
  maximum?: number;
  /** iOS's UIDatePicker style: `compact`, `inline` or `wheels`. */
  pickerStyle: string;
  disabled: boolean;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  onChange?: (value: number) => void;
}

/** Progress: a UIProgressView or UIActivityIndicatorView; Material's linear, circular and loading indicators. */
@iOS({ language: "swift", implementation: { className: "HybridControlProgress" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlProgress" } })
export declare class ControlProgress extends View {
  public constructor();
  /** From 0 to 1, or -1 for an indeterminate spinner. */
  progress: number;
  /** `linear`, `circular` or `loading`. */
  variant: string;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
}

/** Text input: a UITextField or a Material TextInputLayout. */
@iOS({ language: "swift", implementation: { className: "HybridControlTextField" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlTextField" } })
export declare class ControlTextField extends View {
  public constructor();
  value: string;
  placeholder: string;
  /** Hides the text as it is typed. */
  secure: boolean;
  disabled: boolean;
  /** `default`, `email`, `number`, `phone` or `url`. */
  keyboardType: string;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  onChangeText?: (text: string) => void;
  onSubmit?: (text: string) => void;
  /**
   * The return key: `default`, `done`, `next`, `go`, `search` or `send`. With `next` the return
   * key keeps the keyboard up, so JavaScript can move focus to the next field.
   */
  returnKeyType: string;
  /**
   * What the field holds, for autofill and the keyboard's suggestions: `username`, `email`,
   * `password`, `newPassword`, `oneTimeCode`, `name`, `tel`, or `off`; empty for none.
   */
  autoComplete: string;
  /** `none`, `sentences`, `words` or `characters`; empty for the platform's default. */
  autoCapitalize: string;
  /** `on` or `off`; empty for the platform's default. */
  autoCorrect: string;
  /** Shows a button that clears the text while editing. */
  clearButton: boolean;
  /** Wraps the text and grows a line at a time, up to `maxLines`, then scrolls. */
  multiline: boolean;
  /** The most lines a multiline field grows to; 0 for no limit. */
  maxLines: number;
  /** The field's label: Android's floating label, a leading title in a list row on iOS. */
  label: string;
  /** An error shown under the field, in the error colour; empty for none. */
  error: string;
  /** Supporting text shown under the field when there is no error; empty for none. */
  helper: string;
  /** Drops the field's own background, as a field inside a list row does. */
  borderless: boolean;
  /** Starts editing once the field is on screen, raising the keyboard, also inside a sheet. */
  autoFocus: boolean;
  /** The text's size in points; 0 for the platform's own. It follows the system text size. */
  fontSize: number;
  /** `regular`, `medium`, `semibold` or `bold`; empty for the platform's own. */
  fontWeight: string;
  /** Starts editing and shows the keyboard; returns whether the field took focus. */
  focus(): boolean;
}

/**
 * A pressable row that hosts its children: highlights while held on iOS, and shows a bounded
 * ripple on Android, as system list rows do.
 */
@iOS({ language: "swift", implementation: { className: "HybridControlRow" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlRow" } })
export declare class ControlRow extends View {
  public constructor();
  /** Whether the row responds to touch. */
  pressable: boolean;
  onPress?: () => void;
  /** What VoiceOver and TalkBack read for the row; empty to read its text. */
  accessibilityLabel: string;
  /** `checked`, `unchecked`, `mixed`, `selected` or empty, announced with the label. */
  accessibilityState: string;
  /** Whether the row is announced as disabled. */
  accessibilityDisabled: boolean;
}

/** One action revealed by swiping a row. */
export interface ControlSwipeAction {
  title: string;
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon?: string;
  destructive?: boolean;
  /** The action's background as 0xRRGGBBAA; -1 for the platform's own. */
  color: number;
}

/**
 * A row whose children slide aside on a horizontal swipe: iOS reveals the actions as buttons and a
 * full swipe runs the first, and Android runs the first action of the side swiped, as Gmail does.
 */
@iOS({ language: "swift", implementation: { className: "HybridControlSwipeActions" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlSwipeActions" } })
export declare class ControlSwipeActions extends View {
  public constructor();
  /** Revealed by swiping toward the trailing edge, from the leading edge. */
  leading: ControlSwipeAction[];
  /** Revealed by swiping toward the leading edge, from the trailing edge. */
  trailing: ControlSwipeAction[];
  /** Whether swiping across the row runs the side's first action. */
  fullSwipe: boolean;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  /** Called with `leading` or `trailing` and the index of the action run. */
  onAction?: (edge: string, index: number) => void;
}

/** A search field: a UISearchBar, or a Material search field, full-width or docked. */
@iOS({ language: "swift", implementation: { className: "HybridControlSearchBar" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlSearchBar" } })
export declare class ControlSearchBar extends View {
  public constructor();
  value: string;
  placeholder: string;
  /** Android's docked search bar; iOS ignores it. */
  docked: boolean;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  onChangeText?: (text: string) => void;
  onSubmit?: (text: string) => void;
}

/** Shows its children in a sheet over the app: a UISheetPresentationController or a BottomSheetDialog. */
@iOS({ language: "swift", implementation: { className: "HybridControlBottomSheet" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlBottomSheet" } })
export declare class ControlBottomSheet extends View {
  public constructor();
  open: boolean;
  /** iOS sheet heights: `medium` and `large`. */
  detents: string[];
  /** Called when the user dismisses the sheet. */
  onDismiss?: () => void;
}

/** One button of an alert or action sheet. */
export interface ControlDialogAction {
  title: string;
  /** `normal`, `destructive` or `cancel`. */
  role: string;
}

/** Shows alerts and action sheets: UIAlertController on iOS, Material dialogs on Android. */
@iOS({ language: "swift", implementation: { className: "HybridControlDialogs" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlDialogs" } })
export declare class ControlDialogs extends HybridObject {
  public constructor();
  /**
   * Shows an `alert` or an `actionSheet` and calls `onResult` once with the chosen action's
   * index, or -1 when the dialog is dismissed without one.
   */
  show(
    style: string,
    title: string,
    message: string,
    actions: ControlDialogAction[],
    tintColor: number,
    onResult: (index: number) => void,
  ): void;
}

/** A symbol image: an SF Symbol in a UIImageView, or a drawable in an ImageView. */
@iOS({ language: "swift", implementation: { className: "HybridControlIcon" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlIcon" } })
export declare class ControlIcon extends View {
  public constructor();
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  name: string;
  /** The symbol's point size on iOS; Android scales the drawable to the view. */
  size: number;
  /** The colour as 0xRRGGBBAA; -1 for the platform's own. */
  tintColor: number;
  /** What VoiceOver and TalkBack read for the icon; empty hides a decorative icon from them. */
  accessibilityLabel: string;
}

/**
 * Pages its children side by side, one screen-width page at a time: a paging UIScrollView on
 * iOS and a snapping horizontal pager on Android.
 */
@iOS({ language: "swift", implementation: { className: "HybridControlPager" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlPager" } })
export declare class ControlPager extends View {
  public constructor();
  /** The page shown; changing it scrolls there. */
  index: number;
  /** Called when a swipe settles on another page. */
  onIndexChange?: (index: number) => void;
}

/**
 * Pull-to-refresh for the scroll view inside it: a UIRefreshControl on iOS, and Material's pull
 * indicator on Android, a circle in surfaceContainerHigh with a primary arc.
 */
@iOS({ language: "swift", implementation: { className: "HybridControlRefresh" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlRefresh" } })
export declare class ControlRefresh extends View {
  public constructor();
  /** Shows the indicator while true; set it false when the refresh finishes. */
  refreshing: boolean;
  /** The indicator's colour as 0xRRGGBBAA; -1 for the platform's own. */
  tintColor: number;
  onRefresh?: () => void;
}
