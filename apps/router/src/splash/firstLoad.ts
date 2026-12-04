import type { SubscribableStore } from "../router/useSelector";
import type { AnyNitroRouter } from "../router/createRouter";

/** Whether the router is idle at a resolved location, after any root middleware, redirect or error. */
const idle = (router: AnyNitroRouter) => router.state.status === "idle" && router.state.resolvedLocation !== undefined;

/** Resolves once the router is idle at a resolved location. */
function whenIdle(router: AnyNitroRouter): Promise<void> {
  return new Promise((resolve) => {
    if (idle(router)) return resolve();
    const store = router.stores.__store as unknown as SubscribableStore<unknown>;
    const subscription = store.subscribe(() => {
      if (!idle(router)) return;
      subscription.unsubscribe();
      resolve();
    });
  });
}

/**
 * Resolves once the first load settled: the launch finished, including any restore replay, and
 * the router is idle at a resolved location. Between the screens a replay pushes the router is
 * idle too, so idleness alone is not enough.
 */
export async function firstLoadSettled(router: AnyNitroRouter): Promise<void> {
  await router.launched;
  await whenIdle(router);
}
