import { NitroModules } from "nitro-core";
import { processColor, registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { controlPalette, useOptionalTheme } from "../../theme/useTheme";
import type {
  ControlButton,
  ControlContextMenu,
  ControlMenuAction,
  ControlSegmented,
  ControlSwitch,
  ControlSlider,
  ControlPicker,
  ControlDatePicker,
  ControlProgress,
  ControlTextField,
  ControlSearchBar,
  ControlBottomSheet,
  ControlIcon,
  ControlPager,
  ControlRow,
  ControlSwipeAction,
  ControlSwipeActions,
  ControlRefresh,
} from "../../specs/Controls.nitro";

/** Props of the native button behind `Button`, `IconButton` and `Menu`. */
export interface NativeButtonProps extends SharedViewProps {
  title: string;
  icon?: string | undefined;
  iconOnly: boolean;
  role: string;
  size: string;
  variant: string;
  disabled: boolean;
  loading: boolean;
  tintColor: number;
  menu: ControlMenuAction[];
  onPress: () => void;
  onPressIn: () => void;
  onMenuOpen: () => void;
  onMenuSelect: (index: number) => void;
}

/** Props of the native view behind `ContextMenu`. */
export interface NativeContextMenuProps extends SharedViewProps {
  menu: ControlMenuAction[];
  onMenuOpen: () => void;
  onMenuSelect: (index: number) => void;
}

/** Props of the native view behind `SegmentedControl`. */
export interface NativeSegmentedProps extends SharedViewProps {
  segments: string[];
  selectedIndex: number;
  disabled: boolean;
  tintColor: number;
  onChange: (index: number) => void;
}

/** Props of the native views behind the value controls; each is the native property of the same name. */
export interface NativeSwitchProps extends SharedViewProps {
  value: boolean;
  title: string;
  disabled: boolean;
  tintColor: number;
  onChange: (value: boolean) => void;
}

export interface NativeSliderProps extends SharedViewProps {
  value: number;
  minimum: number;
  maximum: number;
  step: number;
  disabled: boolean;
  tintColor: number;
  onChange: (value: number) => void;
}

export interface NativePickerProps extends SharedViewProps {
  title: string;
  options: string[];
  selectedIndex: number;
  disabled: boolean;
  tintColor: number;
  onChange: (index: number) => void;
}

export interface NativeDatePickerProps extends SharedViewProps {
  value: number;
  mode: string;
  minimum: number;
  maximum: number;
  pickerStyle: string;
  disabled: boolean;
  tintColor: number;
  onChange: (value: number) => void;
}

export interface NativeProgressProps extends SharedViewProps {
  progress: number;
  variant: string;
  tintColor: number;
}

export interface NativeTextFieldProps extends SharedViewProps {
  value: string;
  placeholder: string;
  secure: boolean;
  disabled: boolean;
  keyboardType: string;
  tintColor: number;
  onChangeText: (text: string) => void;
  onSubmit: (text: string) => void;
  returnKeyType: string;
  autoComplete: string;
  autoCapitalize: string;
  autoCorrect: string;
  clearButton: boolean;
  multiline: boolean;
  maxLines: number;
  label: string;
  error: string;
  helper: string;
  borderless: boolean;
  autoFocus: boolean;
  fontSize: number;
  fontWeight: string;
}

/** Props of the native row behind `ListItem`. */
export interface NativeRowProps extends SharedViewProps {
  pressable: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityState: string;
  accessibilityDisabled: boolean;
}

/** Props of the native view behind pull-to-refresh. */
export interface NativeRefreshProps extends SharedViewProps {
  refreshing: boolean;
  tintColor: number;
  onRefresh: () => void;
}

/** Props of the native row behind `SwipeActions`. */
export interface NativeSwipeActionsProps extends SharedViewProps {
  leading: ControlSwipeAction[];
  trailing: ControlSwipeAction[];
  fullSwipe: boolean;
  tintColor: number;
  onAction: (edge: string, index: number) => void;
}

export interface NativeSearchBarProps extends SharedViewProps {
  value: string;
  placeholder: string;
  docked: boolean;
  tintColor: number;
  onChangeText: (text: string) => void;
  onSubmit: (text: string) => void;
}

export interface NativeBottomSheetProps extends SharedViewProps {
  open: boolean;
  detents: string[];
  onDismiss: () => void;
}

export interface NativeIconProps extends SharedViewProps {
  name: string;
  size: number;
  tintColor: number;
  accessibilityLabel: string;
}

export interface NativePagerProps extends SharedViewProps {
  index: number;
  onIndexChange: (index: number) => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    FlyckButton: { view: ControlButton; props: NativeButtonProps };
    FlyckContextMenu: { view: ControlContextMenu; props: NativeContextMenuProps };
    FlyckSegmented: { view: ControlSegmented; props: NativeSegmentedProps };
    FlyckSwitch: { view: ControlSwitch; props: NativeSwitchProps };
    FlyckSlider: { view: ControlSlider; props: NativeSliderProps };
    FlyckPicker: { view: ControlPicker; props: NativePickerProps };
    FlyckDatePicker: { view: ControlDatePicker; props: NativeDatePickerProps };
    FlyckProgress: { view: ControlProgress; props: NativeProgressProps };
    FlyckTextField: { view: ControlTextField; props: NativeTextFieldProps };
    FlyckSearchBar: { view: ControlSearchBar; props: NativeSearchBarProps };
    FlyckBottomSheet: { view: ControlBottomSheet; props: NativeBottomSheetProps };
    FlyckIcon: { view: ControlIcon; props: NativeIconProps };
    FlyckPager: { view: ControlPager; props: NativePagerProps };
    FlyckRow: { view: ControlRow; props: NativeRowProps };
    FlyckSwipeActions: { view: ControlSwipeActions; props: NativeSwipeActionsProps };
    FlyckRefresh: { view: ControlRefresh; props: NativeRefreshProps };
  }
}

/** The theme's primary colour as the controls' tint, or -1 for the platform's own accent. */
export function useControlTint(): number {
  const primary = useOptionalTheme()?.colors.primary;
  if (primary === undefined) return -1;
  // On Android the scheme seeded from the theme's primary gives the primary for the scheme shown,
  // a lighter tone in dark, as Material's own controls take it.
  return controlPalette()?.primary ?? processColor(primary);
}

/**
 * The tint for buttons and menu buttons. On Android their Material colours come from a context
 * seeded from the theme's primary, which repaints the moment the scheme changes; a fixed tint would
 * keep the last scheme's tone until JavaScript renders again, so none is passed there.
 */
export function useButtonTint(): number {
  const tint = useControlTint();
  return tint !== -1 && controlPalette() !== undefined ? -1 : tint;
}

// What nitrogen's generated binding does; importing that CommonJS file would bundle it into dist.
export const create = <T>(name: string) => new (NitroModules.getHybridClass(`flyck.${name}`) as new () => T)();

/** Every prop is a plain native property of the same name. */
export function setters<Props extends object>(keys: readonly (keyof Props & string)[]) {
  return Object.fromEntries(
    keys.map((key) => [
      key,
      (view: Record<string, unknown>, value: unknown) => {
        view[key] = value;
      },
    ]),
  );
}

export const NativeButton = registerView("FlyckButton", () => create<ControlButton>("ControlButton"), {
  ...viewPropsSetters,
  ...setters<NativeButtonProps>([
    "title",
    "icon",
    "iconOnly",
    "role",
    "size",
    "variant",
    "disabled",
    "loading",
    "tintColor",
    "menu",
    "onPress",
    "onPressIn",
    "onMenuOpen",
    "onMenuSelect",
  ]),
} as never);

export const NativeContextMenu = registerView(
  "FlyckContextMenu",
  () => create<ControlContextMenu>("ControlContextMenu"),
  { ...viewPropsSetters, ...setters<NativeContextMenuProps>(["menu", "onMenuOpen", "onMenuSelect"]) } as never,
);

export const NativeSegmented = registerView("FlyckSegmented", () => create<ControlSegmented>("ControlSegmented"), {
  ...viewPropsSetters,
  ...setters<NativeSegmentedProps>(["segments", "selectedIndex", "disabled", "tintColor", "onChange"]),
} as never);

export const NativeSwitch = registerView("FlyckSwitch", () => create<ControlSwitch>("ControlSwitch"), {
  ...viewPropsSetters,
  ...setters<NativeSwitchProps>(["value", "title", "disabled", "tintColor", "onChange"]),
} as never);

export const NativeSlider = registerView("FlyckSlider", () => create<ControlSlider>("ControlSlider"), {
  ...viewPropsSetters,
  ...setters<NativeSliderProps>(["value", "minimum", "maximum", "step", "disabled", "tintColor", "onChange"]),
} as never);

export const NativePicker = registerView("FlyckPicker", () => create<ControlPicker>("ControlPicker"), {
  ...viewPropsSetters,
  ...setters<NativePickerProps>(["title", "options", "selectedIndex", "disabled", "tintColor", "onChange"]),
} as never);

export const NativeDatePicker = registerView("FlyckDatePicker", () => create<ControlDatePicker>("ControlDatePicker"), {
  ...viewPropsSetters,
  ...setters<NativeDatePickerProps>([
    "value",
    "mode",
    "minimum",
    "maximum",
    "pickerStyle",
    "disabled",
    "tintColor",
    "onChange",
  ]),
} as never);

export const NativeProgress = registerView("FlyckProgress", () => create<ControlProgress>("ControlProgress"), {
  ...viewPropsSetters,
  ...setters<NativeProgressProps>(["progress", "variant", "tintColor"]),
} as never);

export const NativeTextField = registerView("FlyckTextField", () => create<ControlTextField>("ControlTextField"), {
  ...viewPropsSetters,
  ...setters<NativeTextFieldProps>([
    "autoFocus",
    "fontSize",
    "fontWeight",
    "value",
    "placeholder",
    "secure",
    "disabled",
    "keyboardType",
    "tintColor",
    "onChangeText",
    "onSubmit",
    "returnKeyType",
    "autoComplete",
    "autoCapitalize",
    "autoCorrect",
    "clearButton",
    "multiline",
    "maxLines",
    "label",
    "error",
    "helper",
    "borderless",
  ]),
} as never);

export const NativeSearchBar = registerView("FlyckSearchBar", () => create<ControlSearchBar>("ControlSearchBar"), {
  ...viewPropsSetters,
  ...setters<NativeSearchBarProps>(["value", "placeholder", "docked", "tintColor", "onChangeText", "onSubmit"]),
} as never);

export const NativeBottomSheet = registerView(
  "FlyckBottomSheet",
  () => create<ControlBottomSheet>("ControlBottomSheet"),
  { ...viewPropsSetters, ...setters<NativeBottomSheetProps>(["open", "detents", "onDismiss"]) } as never,
);

export const NativeIcon = registerView("FlyckIcon", () => create<ControlIcon>("ControlIcon"), {
  ...viewPropsSetters,
  ...setters<NativeIconProps>(["name", "size", "tintColor", "accessibilityLabel"]),
} as never);

export const NativePager = registerView("FlyckPager", () => create<ControlPager>("ControlPager"), {
  ...viewPropsSetters,
  ...setters<NativePagerProps>(["index", "onIndexChange"]),
} as never);

export const NativeRow = registerView("FlyckRow", () => create<ControlRow>("ControlRow"), {
  ...viewPropsSetters,
  ...setters<NativeRowProps>([
    "pressable",
    "onPress",
    "accessibilityLabel",
    "accessibilityState",
    "accessibilityDisabled",
  ]),
} as never);

export const NativeSwipeActions = registerView(
  "FlyckSwipeActions",
  () => create<ControlSwipeActions>("ControlSwipeActions"),
  {
    ...viewPropsSetters,
    ...setters<NativeSwipeActionsProps>(["leading", "trailing", "fullSwipe", "tintColor", "onAction"]),
  } as never,
);

export const NativeRefresh = registerView("FlyckRefresh", () => create<ControlRefresh>("ControlRefresh"), {
  ...viewPropsSetters,
  ...setters<NativeRefreshProps>(["refreshing", "tintColor", "onRefresh"]),
} as never);
