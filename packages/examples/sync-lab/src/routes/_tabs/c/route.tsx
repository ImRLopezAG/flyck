import { createFileRoute } from "nitro-router";
import { tabIcon } from "../../../tabIcon";
import { tabLab } from "../../../tabLab";

// The tab lab's own tab: hidden until the lab shows it, and the search tab when the lab says so.
export const Route = createFileRoute("/_tabs/c")({
  screen: () => ({
    title: "Lab",
    tabBarIcon: tabLab.search ? undefined : tabIcon("flask", "ic_tab_library"),
    tabHidden: !tabLab.showLab,
    tabRole: tabLab.search ? "search" : undefined,
  }),
});
