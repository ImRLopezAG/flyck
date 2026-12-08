import { Platform } from "nitro-ui-core";
import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import type { SharedViewProps } from "nitro-ui-renderer";
import { useMemo, type ReactNode, type Ref } from "react";
import { menuOf, useRouteActions, viewPropsOf } from "flyck/kit";
import { useMergedRef } from "./base/controlled";
import { NativeContextMenu } from "./base/controls";
import type { MenuItems } from "./Menu";
import { useRowCollapse } from "./rowCollapse";

/** How long iOS's context menu takes to dismiss. */
const MENU_DISMISS_MS = 350;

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
  const { row, collapse, layoutOf } = useRowCollapse();
  const viewProps = viewPropsOf(record) as { layout?: object; ref?: Ref<unknown> };
  // The app's own ref still gets the native view.
  const ref = useMergedRef(viewProps.ref, row as Ref<unknown>);
  return (
    <NativeContextMenu
      {...viewProps}
      ref={ref as never}
      {...layoutOf(viewProps.layout, (viewProps as { style?: object }).style)}
      menu={menu}
      onMenuOpen={actions.menuOpen}
      // A destructive item, such as Delete, closes the row's gap as it goes.
      onMenuSelect={(index) => {
        // The row closes once iOS's menu has finished dismissing, as UIKit removes a row after it.
        if (menu[index]?.destructive === true)
          setTimeout(() => collapse(() => actions.menuSelect(index)), Platform.OS === "ios" ? MENU_DISMISS_MS : 0);
        else actions.menuSelect(index);
      }}
    >
      {props.children}
    </NativeContextMenu>
  );
}
