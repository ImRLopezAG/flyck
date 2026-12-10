import { createFileRoute } from "flyck";
import homeIcon from "../../../../public/icons/home.svg";
import { tabIcon } from "../../../tabIcon";

export const Route = createFileRoute("/_tabs/examples")({
  screen: () => ({ title: "Examples", tabBarIcon: tabIcon("house", homeIcon) }),
});
