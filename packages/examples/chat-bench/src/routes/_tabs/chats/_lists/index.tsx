import { createFileRoute, Link, openDrawer, useRouter, useTheme } from "flyck";
import { Platform } from "nitro-ui-core";
import { NewChatFab } from "../../../../app/NewChatFab";
import { ContextMenu, SwipeActions } from "@flyck/ui";
import { ScrollView, ScrollViewContent, Text, TapGestureRecognizer, View } from "nitro-ui-renderer";
import { useEffect, useMemo, useRef } from "react";
import { person, type ChatSummary } from "../../../../app/directory";
import {
  CHAT_LISTS,
  badgeCount,
  listTime,
  readAll,
  unreadChats,
  updateChat,
  useChats,
  visibleChats,
  type ChatFilter,
  type ChatListId,
} from "../../../../app/store";
import { ACCENT, Avatar, Badge, icon, Secondary, SmallIcon, Title } from "../../../../app/ui";

const FILTERS: readonly ChatFilter[] = ["all", "unread", "favorites", "groups"];

const MORE = {
  title: "More",
  ios: { icon: "ellipsis" },
  android: { icon: "ic_more_vert" },
  menu: [
    { title: "Lists", icon: { ios: "sidebar.leading" }, onPress: () => openDrawer() },
    { title: "Select chats", icon: { ios: "checkmark.circle" }, onPress: () => {} },
    { title: "Read all", icon: { ios: "envelope.open" }, onPress: () => readAll() },
    { title: "Archived", icon: { ios: "archivebox" }, to: "/chats/archived" },
    { title: "Settings", icon: { ios: "gearshape" }, to: "/settings" },
  ],
};

const LIST_IDS: readonly string[] = CHAT_LISTS.map((list) => list.id);

// The chat list, under a large native title. "…" opens a native menu, whose Lists entry opens
// the folders drawer (see ../_lists.tsx); the camera and the prominent "+" sit on the right.
// Filter chips pick which chats show (`?filter=unread`), and a list from the drawer narrows
// them to its chats (`?list=work`).
export const Route = createFileRoute("/_tabs/chats/_lists/")({
  validateSearch: (search: Record<string, unknown>): { filter?: ChatFilter; list?: ChatListId } => ({
    ...(FILTERS.includes(search.filter as ChatFilter) ? { filter: search.filter as ChatFilter } : {}),
    ...(LIST_IDS.includes(search.list as string) ? { list: search.list as ChatListId } : {}),
  }),
  screen: {
    title: "Chats",
    headerLargeTitle: true,
    // iOS: "…" leads the bar. Android: the drawer's navigation icon leads the top app bar (added
    // by the drawer layout) and "…" is the overflow at the end, as Material places them.
    ...(Platform.OS === "ios" ? { headerLeftItems: [MORE] } : {}),
    // iOS: a prominent "+" in the bar. Android: the Material new-chat FAB instead (NewChatFab).
    headerRightItems: [
      { title: "Camera", ios: { icon: "camera" }, android: { icon: "ic_camera" }, onPress: () => {} },
      ...(Platform.OS === "ios"
        ? [{ title: "New chat", ios: { icon: "plus" }, style: "prominent" as const, to: "/new-chat" as const }]
        : [MORE]),
    ],
  },
  component: function Chats() {
    const chats = useChats();
    const router = useRouter();
    const { filter = "all", list } = Route.useSearch();
    const unread = unreadChats(chats);
    // The tab badge is a screen option: re-run the options when the unread count changes.
    const shownUnread = useRef(unread);
    useEffect(() => {
      if (shownUnread.current === unread) return;
      shownUnread.current = unread;
      void router.invalidate();
    }, [unread, router]);
    const counts: Record<ChatFilter, number | undefined> = {
      all: undefined,
      unread: unread,
      favorites: undefined,
      groups: chats.filter((chat) => !chat.archived && chat.kind === "group").length,
    };
    const shown = visibleChats(chats, filter, list);
    const archived = chats.filter((chat) => chat.archived).length;
    return (
      <View layout={{ flex: 1 }}>
        <ScrollView layout={{ flex: 1 }}>
          <ScrollViewContent>
            <FilterChips current={filter} counts={counts} />
            {archived > 0 && filter === "all" ? (
              <Link
                to="/chats/archived"
                layout={{ flexDirection: "row", paddingHorizontal: 16, paddingVertical: 10, gap: 18 }}
              >
                <SmallIcon name={icon("archivebox")} size={20} />
                <Title weight="regular">Archived</Title>
                <View layout={{ flex: 1 }} />
                <Secondary>{String(archived)}</Secondary>
              </Link>
            ) : null}
            {shown.map((chat) => (
              <ChatRow key={chat.id} chat={chat} />
            ))}
          </ScrollViewContent>
        </ScrollView>
        <NewChatFab />
      </View>
    );
  },
});

const LABELS: Record<ChatFilter, string> = { all: "All", unread: "Unread", favorites: "Favorites", groups: "Groups" };

/** The filter chips. There is no native chip row on iOS, so these are drawn; Android's are drawn to match. */
function FilterChips({ current, counts }: { current: ChatFilter; counts: Record<ChatFilter, number | undefined> }) {
  return (
    <View layout={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingVertical: 8, flexWrap: "wrap" }}>
      {FILTERS.map((filter) => (
        <Chip
          key={filter}
          filter={filter}
          selected={filter === current}
          label={counts[filter] ? `${LABELS[filter]} ${counts[filter]}` : LABELS[filter]}
        />
      ))}
    </View>
  );
}

function Chip({ filter, label, selected }: { filter: ChatFilter; label: string; selected: boolean }) {
  const { colors, colorScheme } = useTheme();
  const idle = colorScheme === "dark" ? 0xffffff1f : 0x0000000f;
  return (
    <Link
      to="/chats"
      search={filter === "all" ? {} : { filter }}
      replace
      layout={{ paddingHorizontal: 14, height: 32, justifyContent: "center" }}
      style={{ background: selected ? 0x1f9d8b40 : idle, cornerRadius: 16 }}
    >
      <Text
        fontSize={15}
        fontWeight={selected ? "semibold" : "regular"}
        color={selected ? ACCENT : colors.text}
        numberOfLines={1}
        iosRenderer="core-text"
      >
        {label}
      </Text>
    </Link>
  );
}

function preview(chat: ChatSummary): string {
  const body =
    chat.last.type === "photo"
      ? "Photo"
      : chat.last.type === "voice"
        ? `Voice message (${chat.last.text})`
        : chat.last.text;
  if (chat.kind === "group" && chat.last.author !== "me")
    return `~${person(chat.last.author)?.name.split(" ")[0]}: ${body}`;
  return body;
}

/**
 * One chat: an avatar, the name and time, and the last message with its marks. Custom-drawn,
 * as no native row holds an avatar with a status ring and two badges, inside native swipe
 * actions and a native context menu.
 */
function ChatRow({ chat }: { chat: ChatSummary }) {
  const router = useRouter();
  const open = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = () => void router.navigate({ to: "/chats/$chatId", params: { chatId: chat.id } });
    return [tap];
  }, [router, chat.id]);
  const unread = chat.unread > 0 || chat.mentioned;
  const ring = chat.kind === "direct" && person(chat.id)?.hasUpdate === true;
  return (
    <SwipeActions
      leading={[
        unread
          ? {
              title: "Read",
              icon: { ios: "message" },
              onPress: () => updateChat(chat.id, { unread: 0, mentioned: false }),
            }
          : { title: "Unread", icon: { ios: "message.badge" }, onPress: () => updateChat(chat.id, { unread: 1 }) },
        {
          title: chat.pinned ? "Unpin" : "Pin",
          icon: { ios: chat.pinned ? "pin.slash" : "pin" },
          onPress: () => updateChat(chat.id, { pinned: !chat.pinned }),
        },
      ]}
      trailing={[
        {
          title: "Archive",
          icon: { ios: "archivebox" },
          color: "#8E8E93",
          onPress: () => updateChat(chat.id, { archived: true }),
        },
      ]}
    >
      <ContextMenu
        items={[
          {
            title: unread ? "Mark as read" : "Mark as unread",
            icon: { ios: "message" },
            onPress: () => updateChat(chat.id, unread ? { unread: 0, mentioned: false } : { unread: 1 }),
          },
          {
            title: chat.pinned ? "Unpin" : "Pin",
            icon: { ios: "pin" },
            onPress: () => updateChat(chat.id, { pinned: !chat.pinned }),
          },
          {
            title: chat.favorite ? "Remove from Favorites" : "Add to Favorites",
            icon: { ios: "heart" },
            onPress: () => updateChat(chat.id, { favorite: !chat.favorite }),
          },
          { title: "Archive", icon: { ios: "archivebox" }, onPress: () => updateChat(chat.id, { archived: true }) },
        ]}
      >
        <View
          gestureRecognizers={open}
          layout={{ flexDirection: "row", paddingHorizontal: 16, paddingVertical: 8, gap: 12, alignItems: "center" }}
        >
          <Avatar image={chat.avatar} size={56} ring={ring} />
          <View layout={{ flex: 1, gap: 2 }}>
            <View layout={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View layout={{ flex: 1 }}>
                <Title>{chat.title}</Title>
              </View>
              {unread ? (
                <Text fontSize={14} color={ACCENT} numberOfLines={1} iosRenderer="core-text">
                  {listTime(chat.minutesAgo)}
                </Text>
              ) : (
                <Secondary size={14}>{listTime(chat.minutesAgo)}</Secondary>
              )}
            </View>
            <View layout={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 22 }}>
              {chat.last.author === "me" && chat.last.ticks !== "none" ? (
                <SmallIcon
                  name={icon(chat.last.ticks === "read" ? "checkmark.double" : "checkmark")}
                  color={chat.last.ticks === "read" ? 0x34b7f1ff : undefined}
                  size={14}
                />
              ) : null}
              {chat.last.type === "photo" ? <SmallIcon name={icon("camera.fill")} size={14} /> : null}
              {chat.last.type === "voice" ? <SmallIcon name={icon("mic.fill")} color={ACCENT} size={14} /> : null}
              <View layout={{ flex: 1 }}>
                <Secondary>{preview(chat)}</Secondary>
              </View>
              {chat.mentioned ? <Badge>@</Badge> : null}
              {chat.unread > 0 ? <Badge>{badgeCount(chat.unread)}</Badge> : null}
              {chat.pinned && !unread ? <SmallIcon name={icon("pin.fill")} size={14} /> : null}
            </View>
          </View>
        </View>
      </ContextMenu>
    </SwipeActions>
  );
}
