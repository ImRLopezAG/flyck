import { createFileRoute } from "flyck";
import { tabIcon } from "../../../chat/tabIcon";

export const Route = createFileRoute("/_tabs/calls")({
  screen: () => ({ title: "Calls", tabBarIcon: tabIcon("phone.fill", "ic_tab_calls") }),
});
