import { createFileRoute } from "flyck";
import sidebarIcon from "../../../../public/icons/sidebar.svg";
import { tabIcon } from "../../../tabIcon";

// Upstream's split tab: the notes are the sidebar, a note is the detail, stacked at compact width.
export const Route = createFileRoute("/_tabs/split")({
  navigator: "split",
  screen: () => ({ title: "Split", tabBarIcon: tabIcon("sidebar.left", sidebarIcon) }),
});
