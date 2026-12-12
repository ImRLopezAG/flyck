import { createFileRoute } from "flyck";
import { tabIcon } from "../modules/tabIcon";

export const Route = createFileRoute("/_tabs/updates")({
  screen: ({ t }) => ({ title: t("Updates"), tabBarIcon: tabIcon("circle.dashed.inset.filled", "ic_tab_updates") }),
});
