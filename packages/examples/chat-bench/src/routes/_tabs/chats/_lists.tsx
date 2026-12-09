import { createFileRoute } from "flyck";
import { archivedChats, CHAT_LISTS, chatStore, unreadChats } from "../../../app/store";

// The chat list's folders in a native drawer: All, Unread, Favorites and Groups, the user's own
// lists, and Archived. On an iPad or a wide Android window the list docks beside the chats as a
// sidebar; on a phone it opens over them from the "…" menu's Lists entry or an edge swipe, so the
// five bottom tabs stay as they are. The conversation is outside this layout: its own back swipe
// stays free. Picking a folder replaces the chats screen, and the folder matching the location
// shows selected. The function re-runs when the chat list invalidates the router, so the counts
// stay current.
export const Route = createFileRoute("/_tabs/chats/_lists")({
  navigator: "drawer",
  drawer: ({ t }) => {
    const chats = chatStore.get();
    const listTitles: Record<string, string> = { family: t("Family"), work: t("Work") };
    return {
      title: t("Lists"),
      items: [
        {
          id: "all",
          title: t("All chats"),
          icon: { ios: "bubble.left.and.bubble.right", android: "ic_chat" },
          to: "/chats",
        },
        {
          id: "unread",
          title: t("Unread"),
          icon: { ios: "envelope.badge", android: "flyck_symbol_mail" },
          to: "/chats",
          search: { filter: "unread" },
          badge: unreadChats(chats),
        },
        {
          id: "favorites",
          title: t("Favorites"),
          icon: { ios: "star", android: "ic_star" },
          to: "/chats",
          search: { filter: "favorites" },
        },
        {
          id: "groups",
          title: t("Groups"),
          icon: { ios: "person.3", android: "ic_tab_communities" },
          to: "/chats",
          search: { filter: "groups" },
        },
      ],
      sections: [
        {
          title: t("Your lists"),
          items: CHAT_LISTS.map((list) => ({
            id: list.id,
            title: listTitles[list.id] ?? list.title,
            icon: { ios: "list.bullet", android: "flyck_symbol_bookmark" },
            to: "/chats",
            search: { list: list.id },
          })),
        },
        {
          items: [
            {
              id: "archived",
              title: t("Archived"),
              icon: { ios: "archivebox", android: "ic_archive" },
              to: "/chats/archived",
              badge: archivedChats(chats),
            },
          ],
        },
      ],
    };
  },
});
