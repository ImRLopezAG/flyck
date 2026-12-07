import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import { useContext, useMemo, useRef } from "react";
import type { RouteTarget } from "./target";
import { RouterContext } from "../router/context";
import { preloadLink } from "../router/preload";

/** One entry of a native menu, as `@flyck/ui`'s menu controls take it. */
export interface ControlMenuAction {
  title: string;
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon?: string;
  destructive?: boolean;
  disabled?: boolean;
}
import { iconName, type PlatformIcon } from "./icon";

/**
 * What pressing a control does: run `onPress`, then, unless it returned `false`, navigate to
 * the optional typed target, whose loaders start on press-in.
 */
export type RouteAction<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = undefined,
> = RouteTarget<TRouter, TTo> & {
  /** Runs before navigating; navigation is skipped when it returns `false`. */
  onPress?: () => boolean | void;
};

/** One entry of a `Menu` or `ContextMenu`. */
export type MenuItem<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = undefined,
> = RouteAction<TRouter, TTo> & {
  title: string;
  /** An SF Symbol name on iOS, a drawable resource name on Android, or one per platform. */
  icon?: string | PlatformIcon;
  destructive?: boolean;
  disabled?: boolean;
};

type LooseAction = { to?: string; disabled?: boolean; onPress?: () => boolean | void; onPressIn?: () => void } & Record<
  string,
  unknown
>;
type LooseItem = LooseAction & { title: string; icon?: string | PlatformIcon; destructive?: boolean };

const TARGET_KEYS = ["to", "from", "params", "search", "hash", "state", "replace", "resetScroll", "mask"] as const;
// Props a control reads itself; the rest are the native view's own, like `layout` and `style`.
const CONTROL_KEYS = new Set<string>([
  ...TARGET_KEYS,
  "title",
  "icon",
  "iconOnly",
  "role",
  "size",
  "variant",
  "disabled",
  "loading",
  "items",
  "children",
  "onPress",
  "onPressIn",
  "segments",
  "selectedIndex",
  "onChange",
  "ios",
  "android",
]);

/** The props a control passes on to its native view. */
export const viewPropsOf = (props: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(props).filter(([key]) => !CONTROL_KEYS.has(key)));

/** The navigation options of a control's props. */
export const targetOf = (props: Record<string, unknown>) =>
  Object.fromEntries(TARGET_KEYS.filter((key) => props[key] !== undefined).map((key) => [key, props[key]]));

/** The native menu entries of a control's items. */
export const menuOf = (items: readonly LooseItem[]): ControlMenuAction[] =>
  items.map(({ title, icon, destructive, disabled }) => ({
    title,
    ...(iconName(icon) === undefined ? {} : { icon: iconName(icon) }),
    ...(destructive === undefined ? {} : { destructive }),
    ...(disabled === undefined ? {} : { disabled }),
  }));

/** Runs an action: its `onPress`, then, unless that returned `false`, its navigation. */
export function runRouteAction(router: AnyRouter | null, action: LooseAction | undefined) {
  if (action === undefined || action.disabled === true) return;
  if (action.onPress?.() === false) return;
  if (action.to === undefined) return;
  if (router === null) throw new Error("flyck: a control with `to` must render inside the app's router.");
  void router.navigate(targetOf(action) as never);
}

/**
 * Stable callbacks for a control's press-in, press and menu events, reading the latest props.
 * The router is optional: a control without a target works outside a router.
 */
export function useRouteActions(props: LooseAction & { items?: readonly LooseItem[] }) {
  const router = useContext(RouterContext);
  const latest = useRef(props);
  latest.current = props;
  return useMemo(() => {
    const routerFor = (action: LooseAction) => {
      if (action.to === undefined) return undefined;
      if (router === null) throw new Error("flyck: a control with `to` must render inside the app's router.");
      return router as AnyRouter;
    };
    const preload = (action: LooseAction | undefined) => {
      if (action === undefined || action.disabled === true) return;
      const target = routerFor(action);
      if (target !== undefined) preloadLink(target, targetOf(action));
    };
    const run = (action: LooseAction | undefined) => runRouteAction(router, action);
    return {
      pressIn: () => {
        latest.current.onPressIn?.();
        preload(latest.current);
      },
      press: () => run(latest.current),
      // A native menu has no press-in of its own; its targets start loading when it opens.
      menuOpen: () => {
        for (const item of latest.current.items ?? []) preload(item);
      },
      menuSelect: (index: number) => run(latest.current.items?.[index]),
    };
  }, [router]);
}
