import { useStableCallback } from "../base/controlled";
import { processColor, View, type SharedViewProps, type ViewProps } from "nitro-ui-renderer";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { AndroidSnackbar } from "../specs/AndroidControls.nitro";
import { loadHybrid } from "../base/hybrid";
import { getTheme, useOptionalTheme } from "flyck/kit";
import {
  NativeBadge,
  NativeCard,
  NativeCarousel,
  NativeCheckbox,
  NativeChip,
  NativeFab,
  NativeRadioButton,
  NativeSplitButton,
  NativeToggleButton,
  NativeTooltip,
} from "./native";

/** A colour string or 0xRRGGBBAA number, or -1 for the Material default. */
const rgba = (color: string | number | undefined) =>
  color === undefined ? -1 : typeof color === "number" ? color : processColor(color);

/** The Material 3 colour roles {@link MaterialTheme} sets. Unset roles keep Material's own. */
export interface MaterialColors {
  primary?: string | number;
  secondaryContainer?: string | number;
  surface?: string | number;
  surfaceContainer?: string | number;
  onSurface?: string | number;
  outline?: string | number;
  error?: string | number;
}

/** Corner radii in dp: small for chips, medium for cards, large for sheets and carousel items. */
export interface MaterialShapes {
  small?: number;
  medium?: number;
  large?: number;
}

/** What {@link useMaterialTheme} returns. */
export interface MaterialThemeValue {
  colors: MaterialColors;
  shapes: MaterialShapes;
}

const MaterialThemeContext = createContext<MaterialThemeValue | undefined>(undefined);

/** The app theme's colours as Material roles; empty without an app theme. */
function useAppMaterialTheme(): MaterialThemeValue {
  const theme = useOptionalTheme();
  return useMemo(() => {
    if (theme === undefined) return { colors: {}, shapes: {} };
    const { primary, card, background, text, border, notification } = theme.colors;
    return {
      colors: {
        primary,
        surface: background,
        surfaceContainer: card,
        onSurface: text,
        outline: border,
        error: notification,
      },
      shapes: {},
    };
  }, [theme]);
}

/** The Material colours and shapes in effect: the nearest MaterialTheme's, else the app theme's. */
export function useMaterialTheme(): MaterialThemeValue {
  const app = useAppMaterialTheme();
  return useContext(MaterialThemeContext) ?? app;
}

/** Props for {@link MaterialTheme}. */
export interface MaterialThemeProps {
  colors?: MaterialColors;
  shapes?: MaterialShapes;
  children?: ReactNode;
}

/**
 * Sets Material colour roles and shapes for the Android components inside it. Anything it leaves
 * out comes from the enclosing MaterialTheme, or from the app theme (`useTheme()`).
 */
export function MaterialTheme(props: MaterialThemeProps): ReactNode {
  const outer = useMaterialTheme();
  const value = useMemo(
    () => ({
      colors: { ...outer.colors, ...props.colors },
      shapes: { ...outer.shapes, ...props.shapes },
    }),
    [outer, props.colors, props.shapes],
  );
  return <MaterialThemeContext.Provider value={value}>{props.children}</MaterialThemeContext.Provider>;
}

/** Props for a {@link Badge}. */
export interface BadgeProps extends Omit<SharedViewProps, "children"> {
  /** Short text, such as a count; without it the badge is a small dot. */
  text?: string | number;
  containerColor?: string;
  contentColor?: string;
}

/** A Material 3 badge: a dot, or a pill with a count. */
export function Badge(props: BadgeProps): ReactNode {
  const { text, containerColor, contentColor, layout, ...view } = props;
  const theme = useMaterialTheme();
  const label = text === undefined ? "" : String(text);
  return (
    <NativeBadge
      {...view}
      layout={label === "" ? { width: 6, height: 6, ...layout } : { height: 16, ...layout }}
      text={label}
      containerColor={rgba(containerColor ?? theme.colors.error)}
      contentColor={rgba(contentColor)}
    />
  );
}

/** Props for a {@link BadgedBox}. */
export interface BadgedBoxProps extends ViewProps {
  /** Usually a {@link Badge}. */
  badge: ReactNode;
  children?: ReactNode;
}

/** Its children, usually an icon, with `badge` over their top-trailing corner. */
export function BadgedBox(props: BadgedBoxProps): ReactNode {
  const { badge, layout, children, ...view } = props;
  return (
    <View {...view} layout={{ alignSelf: "flex-start", ...layout }}>
      {children}
      <View layout={{ position: "absolute", top: -4, right: -6, alignItems: "flex-end" }}>{badge}</View>
    </View>
  );
}

/** Props for a {@link Card}. */
export interface CardProps extends SharedViewProps {
  /** Defaults to `elevated`. */
  variant?: "elevated" | "filled" | "outlined";
  containerColor?: string;
  /** An outline colour; gives any variant a 1dp outline. */
  strokeColor?: string;
  /** Corner radius in dp; the MaterialTheme's medium shape by default. */
  radius?: number;
  /** Shadow elevation in dp. */
  elevation?: number;
  /** Makes the card tappable, with a ripple. */
  onPress?: () => void;
  children?: ReactNode;
}

/** A MaterialCardView holding its children. */
export function Card(props: CardProps): ReactNode {
  const { variant, containerColor, strokeColor, radius, elevation, onPress, ...view } = props;
  const theme = useMaterialTheme();
  const kind = variant ?? "elevated";
  const themed = kind === "filled" ? theme.colors.surfaceContainer : theme.colors.surface;
  return (
    <NativeCard
      {...view}
      variant={kind}
      containerColor={rgba(containerColor ?? themed)}
      strokeColor={rgba(strokeColor ?? (kind === "outlined" ? theme.colors.outline : undefined))}
      shapeRadius={radius ?? theme.shapes.medium ?? -1}
      shadowElevation={elevation ?? -1}
      pressable={onPress !== undefined}
      onPress={useStableCallback(onPress)}
    />
  );
}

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

/** Props for a {@link Chip}. */
export interface ChipProps extends Omit<SharedViewProps, "children"> {
  label: string;
  /** Defaults to `assist`. A `filter` chip shows `selected`. */
  variant?: "assist" | "filter" | "input" | "suggestion";
  /** A drawable resource name. */
  icon?: string;
  selected?: boolean;
  /** Shows a close icon; `input` chips always have one. */
  onClose?: () => void;
  onPress?: () => void;
  disabled?: boolean;
  containerColor?: string;
  /** Corner radius in dp; the MaterialTheme's small shape by default. */
  radius?: number;
}

/** A Material Chip. */
export function Chip(props: ChipProps): ReactNode {
  const { label, variant, icon, selected, onClose, onPress, disabled, containerColor, radius, ...view } = props;
  const theme = useMaterialTheme();
  return (
    <NativeChip
      {...view}
      text={label}
      chipStyle={variant ?? "assist"}
      icon={icon ?? ""}
      selected={selected === true}
      closable={onClose !== undefined}
      disabled={disabled === true}
      containerColor={rgba(containerColor ?? theme.colors.surfaceContainer)}
      tintColor={rgba(theme.colors.secondaryContainer ?? theme.colors.primary)}
      shapeRadius={radius ?? theme.shapes.small ?? -1}
      onPress={useStableCallback(onPress)}
      onClose={useStableCallback(onClose)}
    />
  );
}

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
