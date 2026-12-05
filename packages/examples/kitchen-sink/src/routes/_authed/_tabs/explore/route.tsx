import { createFileRoute } from "nitro-router";
import { tabIcon } from "../../../../tabIcon";

export const Route = createFileRoute("/_authed/_tabs/explore")({
  screen: () => ({ title: "Explore", tabBarIcon: tabIcon("safari", "ic_tab_explore"), tabBarBadge: 6 }),
});
