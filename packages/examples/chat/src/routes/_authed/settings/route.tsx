import { createFileRoute } from "flyck";
import { tabIcon } from "../../../tabIcon";

export const Route = createFileRoute("/_authed/settings")({
  screen: () => ({ title: "Settings", tabBarIcon: tabIcon("gearshape", "ic_tab_settings") }),
});
