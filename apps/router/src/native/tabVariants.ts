import type { OutletTreeSnapshot } from "../history/outletHistory";

/** Android's bottom navigation holds at most this many items. */
const ANDROID_MAX_TABS = 5;

/**
 * Where tapping the selected tab goes: its stack's root entry when the stack is deeper, or
 * `undefined` when it is already at the root, so the tab scrolls to its top instead.
 */
export function tabRootHref(snapshot: OutletTreeSnapshot, tab: string): string | undefined {
  const stack = snapshot.outlets[tab];
  if (stack === undefined || stack.length < 2) return undefined;
  return stack[0]!.href;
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
  const names = shown.map((tab) => tab.id).join(", ");
  const selectedHidden = worst > shown.length ? ", counting a selected hidden tab," : "";
  throw new Error(
    `${layoutId} shows ${worst} tabs${selectedHidden} and Android's bottom navigation holds at most ${ANDROID_MAX_TABS}: ${names}. ` +
      "Set tabHidden on the tabs to leave out, or move them into a screen of their own.",
  );
}
