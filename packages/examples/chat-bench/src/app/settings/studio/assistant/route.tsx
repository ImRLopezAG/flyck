import { createFileRoute } from "flyck";
import { tabIcon } from "../../../modules/helpers/tab-icon";

export const Route = createFileRoute("/settings/studio/assistant")({
  screen: () => ({ title: "Assistant", tabBarIcon: tabIcon("bubble.left.and.bubble.right.fill", "ic_tab_chats") }),
});
