import type { ColorValue } from "nitro-ui-renderer";
import type { ComponentType } from "react";
import type { Theme } from "../theme/defineTheme";
import type { PlatformIcon } from "../navigation/icon";

export type ToastPosition = "top" | "bottom" | "center";
export type ToastHaptic = "success" | "warning" | "error";

/** A toast's colours and shape. */
export interface ToastStyle {
  backgroundColor?: ColorValue;
  textColor?: ColorValue;
  actionColor?: ColorValue;
  borderRadius?: number;
  borderColor?: ColorValue;
  /** A soft drop shadow beneath the toast. */
  shadow?: boolean;
  /** A system material behind the toast instead of a solid background. */
  blur?: "regular" | "prominent";
}

/** How a toast looks and behaves; every level of configuration sets some of it. */
export interface ToastAppearance {
  /** An SF Symbol name on iOS and a drawable name on Android, or one per platform, as tab icons take. */
  icon?: string | PlatformIcon;
  position?: ToastPosition;
  /** Distance from the safe area's edge, in points. */
  offset?: number;
  /** `fill` spans the screen, `fit` hugs the content, a number is points. */
  width?: "fill" | "fit" | number;
  maxWidth?: number;
  style?: ToastStyle;
  /** Milliseconds on screen, or `infinite` until dismissed. */
  duration?: number | "infinite";
  haptic?: ToastHaptic;
  swipeToDismiss?: boolean;
}

/** A button on a toast. */
export interface ToastAction {
  label: string;
  onPress: () => void;
}

/** What a toast says, and where a tap on it goes. */
export interface ToastContent {
  title?: string;
  description?: string;
  action?: ToastAction;
  /** The app href a tap on the toast navigates to. */
  href?: string;
  /** Runs when the toast is tapped, instead of navigating. */
  onPress?: () => void;
}

/** What a custom toast's component receives besides its own props. */
export interface ToastRenderProps {
  dismiss: () => void;
}

/** A named toast style in `__root`'s config; with `render`, `toast.variant` renders that component. */
export interface ToastVariant<TProps = any> extends ToastAppearance {
  render?: ComponentType<TProps & ToastRenderProps>;
}

/** `__root`'s toast defaults. */
export interface ToastRootConfig extends ToastAppearance {
  /** How many toasts show at once; more wait for one to go. Defaults to 3. */
  maxVisible?: number;
  variants?: Record<string, ToastVariant>;
}

/** `__root`'s `toast` option: the defaults, or a function of the theme re-evaluated for each toast. */
export type ToastRootOption = ToastRootConfig | ((args: { theme: Theme | undefined }) => ToastRootConfig);

/** A route's `toast` option, which overrides `__root`'s defaults while the route is on screen. */
export type ToastRouteOption = ToastAppearance | ((args: { theme: Theme | undefined }) => ToastAppearance);

/** One toast with every setting decided. */
export interface ResolvedToast extends ToastContent {
  icon?: string | PlatformIcon;
  position: ToastPosition;
  offset: number;
  width: "fill" | "fit" | number;
  maxWidth: number;
  style: ToastStyle & Required<Pick<ToastStyle, "backgroundColor" | "textColor" | "actionColor" | "borderRadius">>;
  duration: number | "infinite";
  haptic?: ToastHaptic;
  swipeToDismiss: boolean;
  render?: ComponentType<any>;
  props?: Record<string, unknown>;
}

/** What every toast starts from. */
export const BUILT_IN_TOAST = {
  position: "top",
  offset: 8,
  width: "fit",
  maxWidth: 560,
  duration: 4000,
  swipeToDismiss: true,
  style: { backgroundColor: "#323232", textColor: "#ffffff", actionColor: "#8ab4f8", borderRadius: 14 },
} as const satisfies Omit<ResolvedToast, "title">;

const BUILT_IN_VARIANTS: Record<ToastHaptic, ToastVariant> = {
  success: { icon: { ios: "checkmark.circle.fill", android: "ic_toast_success" }, haptic: "success" },
  error: { icon: { ios: "xmark.octagon.fill", android: "ic_toast_error" }, haptic: "error", duration: 6000 },
  warning: { icon: { ios: "exclamationmark.triangle.fill", android: "ic_toast_warning" }, haptic: "warning" },
};

/** `__root`'s config for the theme shown now; `{}` without one. */
export function rootToastConfig(option: ToastRootOption | undefined, theme: Theme | undefined): ToastRootConfig {
  if (option === undefined) return {};
  return typeof option === "function" ? option({ theme }) : option;
}

/** A route's override for the theme shown now; `{}` without one. */
export function routeToastConfig(option: ToastRouteOption | undefined, theme: Theme | undefined): ToastAppearance {
  if (option === undefined) return {};
  return typeof option === "function" ? option({ theme }) : option;
}

function defined<T extends object>(value: T | undefined): Partial<T> {
  if (value === undefined) return {};
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>;
}

/**
 * One toast's settings, lowest to highest: built-in defaults, `__root`'s config, the nearest
 * route's `toast`, the variant, then the call's options. Styles merge key by key.
 */
export function resolveToast(levels: {
  root?: ToastRootConfig;
  route?: ToastAppearance;
  variant?: string;
  call: ToastAppearance & ToastContent & { props?: Record<string, unknown> };
}): ResolvedToast {
  const { variants: _variants, maxVisible: _maxVisible, ...root } = levels.root ?? {};
  let variant: ToastVariant | undefined;
  if (levels.variant !== undefined) {
    const declared = levels.root?.variants?.[levels.variant];
    const builtIn = BUILT_IN_VARIANTS[levels.variant as ToastHaptic];
    if (declared === undefined && builtIn === undefined) {
      throw new Error(`flyck: toast variant "${levels.variant}" is not in __root's toast variants.`);
    }
    variant = { ...builtIn, ...defined(declared), style: { ...builtIn?.style, ...declared?.style } };
  }
  const { render, ...variantAppearance } = variant ?? {};
  const layers = [root, defined(levels.route), defined(variantAppearance), defined(levels.call)];
  const resolved = Object.assign({}, BUILT_IN_TOAST, ...layers.map(({ style: _style, ...rest }) => defined(rest)));
  resolved.style = Object.assign({}, BUILT_IN_TOAST.style, ...layers.map(({ style }) => defined(style)));
  if (render !== undefined) resolved.render = render;
  return resolved as ResolvedToast;
}

const SNACKBAR_STYLE_KEYS: readonly (keyof ToastStyle)[] = ["backgroundColor", "textColor", "actionColor"];

/**
 * Whether Android's Snackbar can show the toast: it sits at the bottom and changes nothing but
 * colours, so the Snackbar keeps its keyboard avoidance and TalkBack behaviour. Everything else
 * uses the overlay.
 */
export function usesSnackbar(toast: ResolvedToast, platform: string): boolean {
  if (platform !== "android" || toast.position !== "bottom") return false;
  if (toast.render !== undefined || toast.icon !== undefined || toast.description !== undefined) return false;
  if (toast.href !== undefined || toast.onPress !== undefined) return false;
  if (toast.width !== BUILT_IN_TOAST.width || toast.maxWidth !== BUILT_IN_TOAST.maxWidth) return false;
  if (toast.offset !== BUILT_IN_TOAST.offset || toast.swipeToDismiss !== BUILT_IN_TOAST.swipeToDismiss) return false;
  return Object.entries(toast.style).every(
    ([key, value]) =>
      SNACKBAR_STYLE_KEYS.includes(key as keyof ToastStyle) ||
      value === undefined ||
      value === (BUILT_IN_TOAST.style as ToastStyle)[key as keyof ToastStyle],
  );
}
