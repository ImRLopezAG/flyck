import { createFileRoute } from "flyck";
import { tabIcon } from "../../../chat/tabIcon";

export const Route = createFileRoute("/_tabs/updates")({
  screen: ({ t }) => ({ title: t("Updates"), tabBarIcon: tabIcon("circle.dashed.inset.filled", "ic_tab_updates") }),
});
