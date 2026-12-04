import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import type { SharedViewProps } from "nitro-ui-renderer";
import { useMemo, type ReactNode } from "react";
import { menuOf, useRouteActions, viewPropsOf } from "./action";
import { NativeContextMenu } from "./base/controls";
import type { MenuItems } from "./Menu";

/** Props for a {@link ContextMenu}: the views it wraps and the items a long press opens. */
export type ContextMenuProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TTos extends readonly (string | undefined)[] = readonly (string | undefined)[],
> = SharedViewProps & {
  items: MenuItems<TRouter, TTos>;
  children?: ReactNode;
};

/**
 * Its children, opening a native menu on long press: a UIContextMenuInteraction on iOS and a
 * PopupMenu on Android. Items take typed targets like a {@link Menu}'s.
 */
export function ContextMenu<
  TRouter extends AnyRouter = RegisteredRouter,
  const TTos extends readonly (string | undefined)[] = readonly (string | undefined)[],
>(props: ContextMenuProps<TRouter, TTos>): ReactNode {
  const record = props as unknown as Record<string, unknown> & { items: [] };
  const actions = useRouteActions(record);
  const menu = useMemo(() => menuOf(record.items), [record.items]);
  return (
    <NativeContextMenu
      {...viewPropsOf(record)}
      menu={menu}
      onMenuOpen={actions.menuOpen}
      onMenuSelect={actions.menuSelect}
    >
      {props.children}
    </NativeContextMenu>
  );
}
