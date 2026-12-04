import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import { useEffect } from "react";
import type { AnyNitroRouter } from "../router/createRouter";
import { useRouter } from "../router/hooks";
import { useIsFocused } from "../native/screenEvents";
import { nativeActivity } from "./native";
import { hrefOf, type RouteTarget } from "./target";

export type UserActivityOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = string,
> = RouteTarget<TRouter, TTo> & {
  title: string;
  /** Offers the screen to the user's other devices. Defaults to true. */
  handoff?: boolean;
  /** Indexes the screen for Spotlight search. Defaults to false. */
  spotlight?: boolean;
};

/**
 * Publishes the screen for Handoff and Spotlight on iOS while it is focused, and stops when it
 * blurs. Continuing it on another device, or from a Spotlight result, opens the target through
 * `router.openUrl` with `source: 'handoff'`. Android has no equivalent; nothing is published.
 */
export function useUserActivity<
  TRouter extends AnyRouter = RegisteredRouter,
  const TTo extends string | undefined = string,
>(options: UserActivityOptions<TRouter, TTo>): void {
  const router = useRouter() as AnyNitroRouter;
  const focused = useIsFocused();
  const { title, handoff = true, spotlight = false, ...target } = options as UserActivityOptions<AnyRouter, string>;
  const href = hrefOf(target, router);
  useEffect(() => {
    if (!focused) return undefined;
    const native = nativeActivity();
    native?.setUserActivity(router.windowId, { title, href, handoff, spotlight });
    return () => native?.setUserActivity(router.windowId, undefined);
  }, [router, focused, title, href, handoff, spotlight]);
}
