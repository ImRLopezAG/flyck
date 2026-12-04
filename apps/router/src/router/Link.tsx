import type { AnyRouter, LinkOptions, RegisteredRouter } from "@tanstack/router-core";
import { TapGestureRecognizer, View } from "nitro-ui-renderer";
import { useMemo, useRef, type ComponentProps, type ReactNode } from "react";
import { useRouter } from "./hooks";

type ViewProps = Omit<ComponentProps<typeof View>, "gestureRecognizers" | "children">;

export type LinkProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string | undefined = ".",
> = LinkOptions<TRouter, TFrom, TTo> &
  ViewProps & {
    children?: ReactNode;
    /** Runs before navigating; navigation is skipped when it returns `false`. */
    onPress?: () => boolean | void;
  };

/**
 * `Route.Link`: a `Link` that resolves relative targets from the route's path. Its props are
 * typed from `string` rather than the route's path, because router-core's mask options make a
 * route-specific `Link` incompatible with `AnyRoute` under `exactOptionalPropertyTypes`.
 */
export type RouteLink<_TFrom extends string> = <
  TRouter extends AnyRouter = RegisteredRouter,
  const TTo extends string | undefined = undefined,
>(
  props: LinkProps<TRouter, string, TTo>,
) => ReactNode;

const NAVIGATION_KEYS = [
  "to",
  "from",
  "params",
  "search",
  "hash",
  "state",
  "replace",
  "resetScroll",
  "mask",
  "ignoreBlocker",
  "reloadDocument",
  "viewTransition",
  "hashScrollIntoView",
  "preload",
  "preloadDelay",
  "unsafeRelative",
  "href",
  "disabled",
  "activeOptions",
  "startTransition",
  "slot",
] as const;

/** A pressable view that navigates on tap. */
export function Link<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string = string,
  const TTo extends string | undefined = undefined,
>(props: LinkProps<TRouter, TFrom, TTo>): ReactNode {
  const router = useRouter();
  const latest = useRef(props);
  latest.current = props;
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = () => {
      const current = latest.current as Record<string, unknown> & LinkProps;
      if (current.disabled === true) return;
      if (current.onPress?.() === false) return;
      const navigation = Object.fromEntries(
        NAVIGATION_KEYS.filter((key) => key in current).map((key) => [key, current[key]]),
      );
      void router.navigate(navigation as never);
    };
    return [tap];
  }, [router]);
  const view = { ...(props as Record<string, unknown>) };
  for (const key of [...NAVIGATION_KEYS, "onPress", "children"]) delete view[key];
  return (
    <View {...(view as ViewProps)} gestureRecognizers={gestures}>
      {props.children}
    </View>
  );
}
