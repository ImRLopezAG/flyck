import { createFileRoute } from "flyck";
import textIcon from "../../../../public/icons/text.svg";
import { tabIcon } from "../../../tabIcon";

export const Route = createFileRoute("/_tabs/typography")({
  screen: () => ({ title: "Typography", tabBarIcon: tabIcon("textformat", textIcon), tabBarBadge: "cool" }),
});
