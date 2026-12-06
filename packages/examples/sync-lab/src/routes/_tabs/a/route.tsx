import { createFileRoute } from "nitro-router";
import { tabIcon } from "../../../tabIcon";
import { tabLab } from "../../../tabLab";

const badge = () => (tabLab.badge === "count" ? 3 : tabLab.badge === "dot" ? true : undefined);

export const Route = createFileRoute("/_tabs/a")({
  // The tab's own options are tab bar options; its badge comes from its screen options.
  // `{ t }` re-runs on a locale switch, so the tab retitles in place.
  screen: ({ t }) => ({ title: t("Inbox"), tabBarIcon: tabIcon("tray", "ic_tab_inbox"), tabBarBadge: badge() }),
  // Defaults for every screen in the Inbox stack.
  screenOptions: { headerTintColor: 0xff8c00ff },
});
