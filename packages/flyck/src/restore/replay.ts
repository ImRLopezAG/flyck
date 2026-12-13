import { isRedirectState } from "../history/outletHistory";
import { isNotFound } from "../router/context";
import type { AnyFlyck } from "../router/createRouter";
import { TABS_HOST, type RestoreSnapshot } from "./snapshot";

/** What middleware and `onEnter` read from `location.state.source` while state is restored. */
export const RESTORE_SOURCE = "restore";

/**
 * Pushes an outlet's saved screens through `router`, the normal navigation pipeline, so guards
 * and loaders run. Screens the outlet already starts with are skipped. A redirect or not-found
 * stops the outlet there. Returns how many screens it pushed.
 */
async function replayOutlet(router: AnyFlyck, outlet: string, hrefs: readonly string[], stopped: () => boolean) {
  let pushed = 0;
  for (const [index, href] of hrefs.entries()) {
    if (stopped()) break;
    if (href === TABS_HOST) continue;
    if (index === 0 && router.outlets.snapshot().outlets[outlet]?.[0]?.href === href) continue;
    await router.navigate({ href, state: { source: RESTORE_SOURCE } } as never);
    const location = router.state.location;
    const redirected = isRedirectState(location.state);
    if (redirected || location.href !== href || router.state.matches.some((match) => isNotFound(match as never))) break;
    pushed++;
  }
  return pushed;
}

/**
 * Rebuilds a saved outlet tree on a router that has loaded its initial route: each tab's stack
 * with the saved tab focused last, then the root stack's screens over the tabs, then each slot.
 */
export async function replaySnapshot(router: AnyFlyck, snapshot: RestoreSnapshot, stopped = () => false) {
  const layout = router.nativeLayout;
  const root = layout.kind === "stack" ? layout.outlet : undefined;
  const rootHrefs = root === undefined ? [] : (snapshot.outlets[root] ?? []);
  // Tabs that were off screen had only their first screens, which they start with anyway.
  const tabsShown = root === undefined || rootHrefs.includes(TABS_HOST);
  const tabs = layout.tabs ?? [];
  if (tabsShown) {
    const focused = tabs.includes(snapshot.focused) ? snapshot.focused : undefined;
    for (const tab of tabs) {
      if (tab !== focused) await replayOutlet(router, tab, snapshot.outlets[tab] ?? [], stopped);
    }
    if (focused !== undefined) {
      const pushed = await replayOutlet(router, focused, snapshot.outlets[focused] ?? [], stopped);
      const current = router.outlets.snapshot();
      if (!stopped() && pushed === 0 && current.focused !== focused) {
        const top = current.outlets[focused]?.at(-1)?.href;
        if (top !== undefined) await router.navigate({ href: top, state: { source: RESTORE_SOURCE } } as never);
      }
    }
  }
  // The screens beneath the tabs are the ones the tabs open over, so only those above them replay.
  if (root !== undefined)
    await replayOutlet(router, root, rootHrefs.slice(rootHrefs.lastIndexOf(TABS_HOST) + 1), stopped);
  // A slot's first screen follows the app's location, so only the screens above it are replayed.
  for (const [name, slot] of Object.entries(router.slots)) {
    await replayOutlet(slot.router, name, (snapshot.outlets[name] ?? []).slice(1), stopped);
  }
}
