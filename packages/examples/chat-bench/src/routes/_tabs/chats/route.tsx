import { createFileRoute } from "flyck";
import { tabIcon } from "../../../chat/tabIcon";
import { chatStore, unreadChats } from "../../../app/store";

// The Chats tab's stack. Its badge counts unread chats; the list invalidates the router when
// that count changes, which re-runs this function.
export const Route = createFileRoute("/_tabs/chats")({
  screen: ({ t }) => {
    const unread = unreadChats(chatStore.get());
    return {
      title: t("Chats"),
      tabBarIcon: tabIcon("bubble.left.and.bubble.right.fill", "ic_tab_chats"),
      ...(unread > 0 ? { tabBarBadge: unread } : {}),
    };
  },
});
