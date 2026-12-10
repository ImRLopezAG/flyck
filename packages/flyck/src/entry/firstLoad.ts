import type { SubscribableStore } from "../router/useSelector";
import type { AnyFlyck } from "../router/createRouter";
// i18n — begin
import { extensionRegistry } from "../extensions";
// i18n — end

/** Whether the router is idle at a resolved location, after any root middleware, redirect or error. */
const idle = (router: AnyFlyck) => router.state.status === "idle" && router.state.resolvedLocation !== undefined;

/** Resolves once the router is idle at a resolved location. */
function whenIdle(router: AnyFlyck): Promise<void> {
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
export function firstLoadSettled(router: AnyFlyck): Promise<void> {
  // One wait per router, shared by the root and the splash, so i18nReady runs once. A failure
  // counts as settled: the error screen is what shows, and the splash must not wait out its cap.
  let settled = settling.get(router);
  if (settled === undefined) {
    settled = waitForFirstLoad(router).catch((error: unknown) => {
      console.error("flyck: the first load failed.", error);
    });
    settling.set(router, settled);
  }
  return settled;
}

const settling = new WeakMap<AnyFlyck, Promise<void>>();

async function waitForFirstLoad(router: AnyFlyck): Promise<void> {
  await router.launched;
  // i18n — begin
  // The first screens show in the OS per-app language, never English first.
  await extensionRegistry.service<() => Promise<void>>("i18nReady")?.();
  // i18n — end
  await whenIdle(router);
}
