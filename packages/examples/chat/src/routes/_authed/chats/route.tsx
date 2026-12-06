import { createFileRoute } from "nitro-router";
import { tabIcon } from "../../../tabIcon";

export const Route = createFileRoute("/_authed/chats")({
  screen: () => ({ title: "Chats", tabBarIcon: tabIcon("bubble.left.and.bubble.right", "ic_tab_chats") }),
});
