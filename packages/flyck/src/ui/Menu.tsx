import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import type { SharedViewProps } from "nitro-ui-renderer";
import { useMemo, type ReactNode } from "react";
import { menuOf, useRouteActions, viewPropsOf, type MenuItem } from "../navigation/action";
import { NativeButton, useButtonTint } from "./base/controls";
import { platformProps, type AndroidButtonOptions, type ButtonOptions, type IosButtonOptions } from "./Button";

/** The items of a menu, each with its own typed target. */
export type MenuItems<TRouter extends AnyRouter, TTos extends readonly (string | undefined)[]> = readonly [
  ...{ [K in keyof TTos]: MenuItem<TRouter, TTos[K]> },
];

/** Props for a {@link Menu}: a button's look, and the items it opens. */
export type MenuProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TTos extends readonly (string | undefined)[] = readonly (string | undefined)[],
> = Omit<SharedViewProps, "children"> &
  Omit<ButtonOptions, "onPressIn"> & {
    items: MenuItems<TRouter, TTos>;
    ios?: Omit<IosButtonOptions, "onPressIn">;
    android?: Omit<AndroidButtonOptions, "onPressIn">;
  };

/**
 * A button that opens a native menu: a UIButton menu on iOS and a PopupMenu on Android. An item
 * with `to` navigates when picked; the menu closes itself, and its targets start loading when it opens.
 */
export function Menu<
  TRouter extends AnyRouter = RegisteredRouter,
  const TTos extends readonly (string | undefined)[] = readonly (string | undefined)[],
>(props: MenuProps<TRouter, TTos>): ReactNode {
  const merged = platformProps(props) as ButtonOptions & Record<string, unknown> & { variant?: string; items: [] };
  const actions = useRouteActions(merged);
  const { title, icon, iconOnly, role, size, variant, disabled, loading, items } = merged;
  const menu = useMemo(() => menuOf(items), [items]);
  const tintColor = useButtonTint();
  return (
    <NativeButton
      tintColor={tintColor}
      {...viewPropsOf(merged)}
      title={title ?? ""}
      icon={icon}
      iconOnly={iconOnly === true}
      role={role ?? "normal"}
      size={size ?? "medium"}
      variant={variant ?? ""}
      disabled={disabled === true}
      loading={loading === true}
      menu={menu}
      onPress={actions.press}
      onPressIn={actions.pressIn}
      onMenuOpen={actions.menuOpen}
      onMenuSelect={actions.menuSelect}
    />
  );
}

/** {@link Menu} under its Compose name. */
export const DropdownMenu = Menu;
