import { createFileRoute } from "flyck";
import { tabIcon } from "../../../chat/tabIcon";

// A split view: the chat list is the sidebar and a conversation the detail. At compact width,
// as on an iPhone, the conversation is pushed over the list instead.
export const Route = createFileRoute("/_tabs/chats")({
  navigator: "split",
  screen: () => ({ title: "Chats", tabBarIcon: tabIcon("bubble.left.and.bubble.right.fill", "ic_tab_chats") }),
});
