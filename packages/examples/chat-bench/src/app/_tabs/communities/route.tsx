import { createFileRoute } from "flyck";
import { tabIcon } from "../../modules/helpers/tab-icon";

export const Route = createFileRoute("/_tabs/communities")({
  screen: ({ t }) => ({ title: t("Communities"), tabBarIcon: tabIcon("person.3.fill", "ic_tab_communities") }),
});
