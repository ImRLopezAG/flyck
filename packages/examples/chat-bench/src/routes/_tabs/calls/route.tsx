import { createFileRoute } from "flyck";
import { tabIcon } from "../../../chat/tabIcon";

export const Route = createFileRoute("/_tabs/calls")({
  screen: ({ t }) => ({ title: t("Calls"), tabBarIcon: tabIcon("phone.fill", "ic_tab_calls") }),
});
