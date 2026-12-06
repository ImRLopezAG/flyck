import { createFileRoute } from "nitro-router";
import { tabIcon } from "../../../../tabIcon";
import { tabBar } from "../../../../tabBar";

// Left out of the tab bar until Settings shows it; the router can still navigate to it.
export const Route = createFileRoute("/_authed/_tabs/library")({
  screen: () => ({
    title: "Library",
    tabBarIcon: tabIcon("books.vertical", "ic_tab_library"),
    tabHidden: !tabBar.showLibrary,
  }),
});
