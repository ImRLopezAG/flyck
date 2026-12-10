import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import type { SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { useRouteActions, viewPropsOf, type RouteAction } from "flyck/kit";
// accessibility — begin
import { useAuditedControl } from "flyck/kit";
// accessibility — end
import { NativeButton, useButtonTint } from "./base/controls";
import { UI_DEFAULTS, withDefaults } from "./defaults";

/** Props a button has on both platforms. */
export interface ButtonOptions {
  /** The label; an icon-only button reads it to accessibility. */
  title?: string;
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon?: string;
  /** Shows the icon alone. */
  iconOnly?: boolean;
  /** `destructive` draws it in the error color; `cancel` gives it the platform's quiet style. */
  role?: "normal" | "destructive" | "cancel";
  size?: "small" | "medium" | "large";
  disabled?: boolean;
  /** Shows a spinner and ignores presses. */
  loading?: boolean;
  /** Called on touch-down, before the press is released. */
  onPressIn?: () => void;
}

/** iOS options; they win over the shared props. */
export interface IosButtonOptions extends ButtonOptions {
  /**
   * The UIButton.Configuration style. The default is `tinted`, a pale fill of the tint with a
   * tinted title, matching Android's tonal default; a `cancel` button is `plain`. `glass` is
   * iOS 26's Liquid Glass and falls back to `bordered`.
   */
  variant?: "plain" | "bordered" | "tinted" | "prominent" | "glass";
}

/** Android options; they win over the shared props. */
export interface AndroidButtonOptions extends ButtonOptions {
  /** The Material 3 button style. The default is `tonal`, matching iOS's tinted default; a `cancel` button is `text`. */
  variant?: "filled" | "tonal" | "outlined" | "text";
}

/** Props for a {@link Button}: shared options, a typed target, and per-platform options. */
export type ButtonProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = undefined,
> = Omit<SharedViewProps, "children"> &
  ButtonOptions &
  RouteAction<TRouter, TTo> & {
    ios?: IosButtonOptions;
    android?: AndroidButtonOptions;
  };

/**
 * The shared props with the running platform's options over them. The build drops literal
 * attributes for the other platform, but props passed through a wrapper keep both, so the
 * platform is chosen at runtime.
 */
export function platformProps<Props extends { ios?: object; android?: object }>(props: Props) {
  const { ios, android, ...shared } = props;
  return { ...shared, ...(Platform.OS === "android" ? android : ios) } as Omit<Props, "ios" | "android"> & {
    variant?: string;
  };
}

/**
 * A native button: a UIButton on iOS and a MaterialButton on Android. With `to`, pressing it
 * navigates and press-in starts the target's loaders.
 */
export function Button<TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = undefined>(
  props: ButtonProps<TRouter, TTo>,
): ReactNode {
  const merged = platformProps(props) as ButtonOptions & Record<string, unknown> & { variant?: string };
  const actions = useRouteActions(merged);
  const { title, icon, iconOnly, role, size, variant, disabled, loading } = merged;
  const tintColor = useButtonTint();
  const styles = withDefaults(UI_DEFAULTS.Button, merged);
  // accessibility — begin
  useAuditedControl(iconOnly === true ? "IconButton" : "Button", title, styles.layout);
  // accessibility — end
  return (
    <NativeButton
      tintColor={tintColor}
      {...viewPropsOf(merged)}
      {...styles}
      title={title ?? ""}
      icon={icon}
      iconOnly={iconOnly === true}
      role={role ?? "normal"}
      size={size ?? "medium"}
      variant={variant ?? ""}
      disabled={disabled === true}
      loading={loading === true}
      menu={NO_ITEMS}
      onPress={actions.press}
      onPressIn={actions.pressIn}
      onMenuOpen={actions.menuOpen}
      onMenuSelect={actions.menuSelect}
    />
  );
}

const NO_ITEMS: never[] = [];

/** {@link Button} showing its icon alone: Android's IconButton, an icon-only UIButton on iOS. */
export function IconButton<
  TRouter extends AnyRouter = RegisteredRouter,
  const TTo extends string | undefined = undefined,
>(props: ButtonProps<TRouter, TTo>): ReactNode {
  return <Button {...(props as ButtonProps)} iconOnly />;
}
