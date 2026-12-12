import { useStableCallback } from "../base/controlled";
// Imports a component moving to the shared layer may drop sit on lines of their own, apart from
// each other, so those changes merge in any order.
import type { SharedViewProps } from "nitro-ui-renderer";
import { useMemo } from "react";
import type { ReactNode } from "react";
import type { AndroidSnackbar } from "../specs/AndroidControls.nitro";
import { loadHybrid } from "../base/hybrid";
import { getTheme } from "flyck/kit";
import { rgba, useMaterialTheme } from "../base/materialTheme";
import {
  NativeCard,
  NativeToggleButton,
  NativeFab,
  NativeCarousel,
  NativeRadioButton,
  NativeCheckbox,
  NativeSplitButton,
  NativeTooltip,
} from "./native";

export {
  MaterialTheme,
  useMaterialTheme,
  type MaterialColors,
  type MaterialShapes,
  type MaterialThemeProps,
  type MaterialThemeValue,
} from "../base/materialTheme";

export { Badge, BadgedBox, type BadgeProps, type BadgedBoxProps } from "../Badge";

// The Material card without the shared Card's title and inset; `Card` from @flyck/ui is a GroupBox on iOS.
export { MaterialCard as Card, type MaterialCardProps as CardProps } from "../Card";

/** Props for a {@link Surface}. */
export interface SurfaceProps extends SharedViewProps {
  color?: string;
  borderColor?: string;
  /** Corner radius in dp; square by default. */
  radius?: number;
  /** Shadow elevation in dp. */
  elevation?: number;
  onPress?: () => void;
  children?: ReactNode;
}

/** A Material surface: a background in the surface colour, with an optional shape, outline and shadow. */
export function Surface(props: SurfaceProps): ReactNode {
  const { color, borderColor, radius, elevation, onPress, ...view } = props;
  const theme = useMaterialTheme();
  return (
    <NativeCard
      {...view}
      variant="surface"
      containerColor={rgba(color ?? theme.colors.surface)}
      strokeColor={rgba(borderColor)}
      shapeRadius={radius ?? -1}
      shadowElevation={elevation ?? -1}
      pressable={onPress !== undefined}
      onPress={useStableCallback(onPress)}
    />
  );
}

// Takes `containerColor` and `radius` directly; `Chip` from @flyck/ui takes them under `android`.
export { MaterialChip as Chip, type MaterialChipProps as ChipProps } from "../Chip";

/** Props for a {@link Checkbox}. */
export interface CheckboxProps extends Omit<SharedViewProps, "children"> {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}

/** A MaterialCheckBox; it shows `checked` and reports taps through `onChange`. */
export function Checkbox(props: CheckboxProps): ReactNode {
  const { checked, onChange, label, disabled, ...view } = props;
  const theme = useMaterialTheme();
  return (
    <NativeCheckbox
      tintColor={rgba(theme.colors.primary)}
      {...view}
      checked={checked}
      label={label ?? ""}
      disabled={disabled === true}
      onChange={useStableCallback(onChange)}
    />
  );
}

/** Props for a {@link RadioButton}. */
export interface RadioButtonProps extends Omit<SharedViewProps, "children"> {
  selected: boolean;
  onPress?: () => void;
  label?: string;
  disabled?: boolean;
}

/** A MaterialRadioButton; select it in `onPress`, and deselect the others of its group. */
export function RadioButton(props: RadioButtonProps): ReactNode {
  const { selected, onPress, label, disabled, ...view } = props;
  const theme = useMaterialTheme();
  return (
    <NativeRadioButton
      tintColor={rgba(theme.colors.primary)}
      {...view}
      selected={selected}
      label={label ?? ""}
      disabled={disabled === true}
      onPress={useStableCallback(onPress)}
    />
  );
}

/** Props for a {@link FloatingActionButton}. */
export interface FloatingActionButtonProps extends Omit<SharedViewProps, "children"> {
  /** A drawable resource name. */
  icon: string;
  /** Makes it an extended FAB with this label. */
  text?: string;
  /** What TalkBack reads, such as "New todo". Needed for an icon-only FAB; defaults to `text`. */
  accessibilityLabel?: string;
  /** Defaults to `normal`. */
  size?: "small" | "normal" | "large";
  containerColor?: string;
  contentColor?: string;
  onPress?: () => void;
}

/** A Material FloatingActionButton, or an ExtendedFloatingActionButton with `text`. */
export function FloatingActionButton(props: FloatingActionButtonProps): ReactNode {
  const { icon, text, accessibilityLabel, size, containerColor, contentColor, onPress, ...view } = props;
  return (
    <NativeFab
      {...view}
      icon={icon}
      text={text ?? ""}
      label={accessibilityLabel ?? ""}
      size={size ?? "normal"}
      containerColor={rgba(containerColor)}
      contentColor={rgba(contentColor)}
      onPress={useStableCallback(onPress)}
    />
  );
}

/** Props for a {@link Tooltip}. */
export interface TooltipProps extends SharedViewProps {
  text: string;
  children?: ReactNode;
}

/** Shows `text` in the platform tooltip when its children are long-pressed. */
export function Tooltip(props: TooltipProps): ReactNode {
  const { text, layout, ...view } = props;
  return <NativeTooltip {...view} layout={{ alignSelf: "flex-start", ...layout }} text={text} />;
}

/** Props for a {@link ToggleButton}. */
export interface ToggleButtonProps extends Omit<SharedViewProps, "children"> {
  title: string;
  checked: boolean;
  onChange?: (checked: boolean) => void;
  /** A drawable resource name. */
  icon?: string;
  disabled?: boolean;
}

/** A checkable MaterialButton: tonal when off, in the primary colour when on. */
export function ToggleButton(props: ToggleButtonProps): ReactNode {
  const { title, checked, onChange, icon, disabled, ...view } = props;
  const theme = useMaterialTheme();
  return (
    <NativeToggleButton
      tintColor={rgba(theme.colors.primary)}
      {...view}
      title={title}
      icon={icon ?? ""}
      checked={checked}
      disabled={disabled === true}
      onChange={useStableCallback(onChange)}
    />
  );
}

/** Props for a {@link SplitButtonLayout}. */
export interface SplitButtonLayoutProps extends Omit<SharedViewProps, "children"> {
  title: string;
  /** A drawable resource name. */
  icon?: string;
  /** What the trailing chevron offers. */
  menu: readonly string[];
  onPress?: () => void;
  /** Called with the index of the menu entry picked. */
  onMenuSelect?: (index: number) => void;
  disabled?: boolean;
}

/** A MaterialSplitButton: a leading action and a trailing chevron that opens a menu. */
export function SplitButtonLayout(props: SplitButtonLayoutProps): ReactNode {
  const { title, icon, menu, onPress, onMenuSelect, disabled, ...view } = props;
  const theme = useMaterialTheme();
  return (
    <NativeSplitButton
      tintColor={rgba(theme.colors.primary)}
      {...view}
      title={title}
      icon={icon ?? ""}
      menu={[...menu]}
      disabled={disabled === true}
      onPress={useStableCallback(onPress)}
      onMenuSelect={useStableCallback(onMenuSelect)}
    />
  );
}

/** One item of a {@link Carousel}. */
export interface CarouselItem {
  title: string;
  /** The item's colour; the MaterialTheme's primary by default. */
  color?: string;
  /** A drawable resource name, drawn centred. */
  icon?: string;
}

/** Props for a {@link Carousel}. */
export interface CarouselProps extends Omit<SharedViewProps, "children"> {
  items: readonly CarouselItem[];
  /** Material's carousel strategies; defaults to `multiBrowse`. */
  strategy?: "multiBrowse" | "hero" | "uncontained";
  /** The width of a large item in dp; defaults to 186. */
  itemWidth?: number;
  /** Corner radius in dp; the MaterialTheme's large shape by default. */
  radius?: number;
  onItemPress?: (index: number) => void;
}

/** A Material carousel: a RecyclerView with CarouselLayoutManager, 196dp tall unless laid out otherwise. */
export function Carousel(props: CarouselProps): ReactNode {
  const { items, strategy, itemWidth, radius, onItemPress, layout, ...view } = props;
  const theme = useMaterialTheme();
  const primary = theme.colors.primary;
  const nativeItems = useMemo(
    () =>
      items.map((item) => ({
        title: item.title,
        color: rgba(item.color ?? primary),
        icon: item.icon ?? "",
      })),
    [items, primary],
  );
  return (
    <NativeCarousel
      {...view}
      layout={{ height: 196, ...layout }}
      items={nativeItems}
      strategy={strategy ?? "multiBrowse"}
      itemWidth={itemWidth ?? 186}
      shapeRadius={radius ?? theme.shapes.large ?? -1}
      onItemPress={useStableCallback(onItemPress)}
    />
  );
}

/** What {@link Snackbar.show} shows. */
export interface SnackbarOptions {
  message: string;
  /** A button label; the promise resolves to `action` when it is tapped. */
  action?: string;
  /** Defaults to `short`. */
  duration?: "short" | "long";
}

let snackbars: AndroidSnackbar | undefined;

/** Material snackbars at the bottom of the screen. */
export const Snackbar = {
  /** Shows a snackbar; resolves to `action` when its button was tapped, `dismissed` otherwise. */
  show(options: SnackbarOptions): Promise<"action" | "dismissed"> {
    snackbars ??= loadHybrid<AndroidSnackbar>("AndroidSnackbar");
    const native = snackbars;
    if (native === undefined) return Promise.reject(new Error("flyck: the native module is missing."));
    const primary = getTheme()?.colors.primary;
    return new Promise((resolve) => {
      native.show(options.message, options.action ?? "", options.duration === "long", rgba(primary), (actioned) =>
        resolve(actioned ? "action" : "dismissed"),
      );
    });
  },
};
