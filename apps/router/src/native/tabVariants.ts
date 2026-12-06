import type { OutletTreeSnapshot } from "../history/outletHistory";

/** Android's bottom navigation holds at most this many items. */
const ANDROID_MAX_TABS = 5;

/**
 * How many screens tapping the selected tab pops to reach its stack's root, through the same
 * history path as the back button, so the native stack animates one pop. 0 at the root, where the
 * tab scrolls to its top instead.
 */
export function tabPopCount(snapshot: OutletTreeSnapshot, tab: string): number {
  const stack = snapshot.outlets[tab];
  return stack === undefined ? 0 : Math.max(0, stack.length - 1);
}

/**
 * Fails a tabs layout that shows more tabs than Android's bottom navigation holds, naming its
 * tabs, instead of Material's crash on the UI thread. iOS gathers the extra tabs in its More tab.
 */
export function checkTabCount(
  layoutId: string,
  tabs: readonly { id: string; hidden: boolean }[],
  platform: string,
): void {
  if (platform !== "android") return;
  const shown = tabs.filter((tab) => !tab.hidden);
  // A hidden tab shows while it is selected, so one of them can join the shown tabs.
  const worst = shown.length + (shown.length < tabs.length ? 1 : 0);
  if (worst <= ANDROID_MAX_TABS) return;
  const names = tabs.map((tab) => (tab.hidden ? `${tab.id} (hidden, shows while selected)` : tab.id)).join(", ");
  const selectedHidden = worst > shown.length ? ", counting a selected hidden tab," : "";
  throw new Error(
    `${layoutId} shows ${worst} tabs${selectedHidden} and Android's bottom navigation holds at most ${ANDROID_MAX_TABS}: ${names}. ` +
      "Set tabHidden on the tabs to leave out, or move them into a screen of their own.",
  );
}
