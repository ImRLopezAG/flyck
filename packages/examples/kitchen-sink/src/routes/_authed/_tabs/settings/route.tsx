import { createFileRoute } from "nitro-router";
import { tabIcon } from "../../../../tabIcon";

export const Route = createFileRoute("/_authed/_tabs/settings")({
  screen: () => ({ title: "Settings", tabBarIcon: tabIcon("gearshape", "ic_tab_settings") }),
});
