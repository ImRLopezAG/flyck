import { createFileRoute } from "nitro-router";
import { tabIcon } from "../../../tabIcon";

export const Route = createFileRoute("/_tabs/a")({
  // The tab's own options are tab bar options; its badge comes from its screen options.
  // `{ t }` re-runs on a locale switch, so the tab retitles in place.
  screen: ({ t }) => ({ title: t("Inbox"), tabBarIcon: tabIcon("tray", "ic_tab_inbox"), tabBarBadge: 3 }),
  // Defaults for every screen in the Inbox stack.
  screenOptions: { headerTintColor: 0xff8c00ff },
});
