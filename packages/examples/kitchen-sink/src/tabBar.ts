import type { TabBarLabelVisibility } from "nitro-router";

/**
 * The tab bar settings the Settings tab changes. The tabs layout reads them when it renders, and
 * `router.invalidate()` renders it again after a change.
 */
export const tabBar: { labels: TabBarLabelVisibility; showLibrary: boolean } = {
  labels: "labeled",
  showLibrary: false,
};
