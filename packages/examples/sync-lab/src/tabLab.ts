import type { TabBarLabelVisibility, TabBarMinimizeBehavior } from "nitro-router";

/**
 * The tab bar variants the tab lab switches. The tab routes read them when the tabs render, and
 * the lab calls `router.invalidate()` to render them again.
 */
export const tabLab: {
  labels: TabBarLabelVisibility;
  minimize: TabBarMinimizeBehavior;
  badge: "count" | "dot" | "none";
  showLab: boolean;
  search: boolean;
} = { labels: "labeled", minimize: "automatic", badge: "count", showLab: false, search: false };

/** Puts the lab back to its defaults, for tests. */
export function resetTabLab(): void {
  Object.assign(tabLab, { labels: "labeled", minimize: "automatic", badge: "count", showLab: false, search: false });
}
