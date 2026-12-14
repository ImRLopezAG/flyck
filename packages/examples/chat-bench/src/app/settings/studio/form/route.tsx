import { createFileRoute } from "flyck";
import { tabIcon } from "../../../modules/helpers/tab-icon";

export const Route = createFileRoute("/settings/studio/form")({
  screen: () => ({ title: "Form", tabBarIcon: tabIcon("person.crop.circle.fill", "ic_tab_you") }),
});
