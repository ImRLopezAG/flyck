import { createFileRoute } from "flyck";
import { tabIcon } from "../../../chat/tabIcon";

export const Route = createFileRoute("/_tabs/you")({
  screen: () => ({ title: "You", tabBarIcon: tabIcon("person.crop.circle.fill", "ic_tab_you") }),
});
