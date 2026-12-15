import { instrumentationOf } from "./instrumentation";
import type { AnyRouter, LinkOptions, RegisteredRouter } from "@tanstack/router-core";
import { LongPressGestureRecognizer, TapGestureRecognizer, View } from "nitro-ui-renderer";
import { useEffect, useMemo, useRef, type ComponentProps, type ReactNode } from "react";
import { useRouter } from "./hooks";
import { preloadLink, preloadModeOf } from "./preload";
import { warmRoute } from "./warm";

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

const navigationOf = (props: Record<string, unknown>) =>
  Object.fromEntries(NAVIGATION_KEYS.filter((key) => key in props).map((key) => [key, props[key]]));

/**
 * A pressable view that navigates on tap. With `preload="intent"` its target starts loading on
 * press-in; with `"viewport"` or `"render"` it loads once the link shows, which in a `List` is
 * when its cell becomes visible.
 */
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
      instrumentationOf(router)?.press();
      if (current.onPress?.() === false) return;
      void router.navigate(navigationOf(current) as never);
    };
    // A zero-length press begins on touch-down. It preloads there and declines to begin, so the
    // tap and any scrolling parent still get the touch.
    const pressIn = new LongPressGestureRecognizer();
    pressIn.minimumPressDuration = 0;
    pressIn.gestureRecognizerShouldBegin = () => {
      const current = latest.current as Record<string, unknown> & LinkProps;
      if (current.disabled !== true) {
        // A touch-down predicts a tap: warm the target's screen code whatever `preload` says,
        // and run its loaders only when the link opts in.
        if (preloadModeOf(router, current.preload) === "intent") preloadLink(router, navigationOf(current), true);
        else warmRoute(router, navigationOf(current));
      }
      return false;
    };
    return [tap, pressIn];
  }, [router]);
  const mode = props.disabled === true ? false : preloadModeOf(router, props.preload);
  const showPreload = mode === "viewport" || mode === "render";
  const href = showPreload
    ? router.buildLocation(navigationOf(props as Record<string, unknown>) as never).href
    : undefined;
  useEffect(() => {
    if (href !== undefined) preloadLink(router, navigationOf(latest.current as Record<string, unknown>), false, href);
  }, [router, href]);
  const view = { ...(props as Record<string, unknown>) };
  for (const key of [...NAVIGATION_KEYS, "onPress", "children"]) delete view[key];
  return (
    <View {...(view as ViewProps)} gestureRecognizers={gestures}>
      {props.children}
    </View>
  );
}
