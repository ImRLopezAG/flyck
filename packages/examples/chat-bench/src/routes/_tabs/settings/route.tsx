import { createFileRoute } from "flyck";
import { tabIcon } from "../../../chat/tabIcon";

export const Route = createFileRoute("/_tabs/settings")({
  screen: () => ({ title: "Settings", tabBarIcon: tabIcon("gearshape.fill", "ic_tab_settings") }),
});
