import { createFileRoute } from "flyck";
import { tabIcon } from "../../modules/helpers/tab-icon";

export const Route = createFileRoute("/_tabs/you")({
  screen: ({ t }) => ({ title: t("You"), tabBarIcon: tabIcon("person.crop.circle.fill", "ic_tab_you") }),
});
