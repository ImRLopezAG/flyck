import { stylex } from "@flyck/style";
import { useExperiment } from "@flyck/flags";
import { useT } from "@flyck/i18n";
import { useListTime } from "../../../modules/hooks/time";
import { AccessibleView, createFileRoute, Link, openDrawer, useRouter, useTheme } from "flyck";
import { Platform } from "nitro-ui-core";
import { NewChatFab } from "./index/modules/components/new-chat-fab";
import { ContextMenu, SwipeActions } from "@flyck/ui";
import { ScrollView, ScrollViewContent, Text, TapGestureRecognizer, View } from "nitro-ui-renderer";
import { useEffect, useMemo, useRef } from "react";
import { person, type ChatSummary } from "../../../../lib/directory";
import {
  CHAT_LISTS,
  badgeCount,
  minutesSince,
  readAll,
  unreadChats,
  updateChat,
  useChats,
  visibleChats,
  type ChatFilter,
  type ChatListId,
} from "../../../../lib/store";
import { ACCENT, Avatar, Badge, icon, Secondary, SmallIcon, Title } from "../../../../components/ui";

const FILTERS: readonly ChatFilter[] = ["all", "unread", "favorites", "groups"];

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
  screen: ({ t }) => {
    const more = {
      title: t("More"),
      ios: { icon: "ellipsis" },
      android: { icon: "ic_more_vert" },
      menu: [
        { title: t("Lists"), icon: { ios: "sidebar.leading" }, onPress: () => openDrawer() },
        { title: t("Read all"), icon: { ios: "envelope.open" }, onPress: () => readAll() },
        { title: t("Archived"), icon: { ios: "archivebox" }, to: "/chats/archived" as const },
        { title: t("Settings"), icon: { ios: "gearshape" }, to: "/settings" as const },
      ],
    };
    return {
      title: t("Chats"),
      headerLargeTitle: true,
      // iOS: "…" leads the bar. Android: the drawer's navigation icon leads the top app bar (added
      // by the drawer layout) and "…" is the overflow at the end, as Material places them.
      ...(Platform.OS === "ios" ? { headerLeftItems: [more] } : {}),
      // iOS: a prominent "+" in the bar. Android: the Material new-chat FAB instead (NewChatFab).
      headerRightItems: [
        { title: t("Camera"), ios: { icon: "camera" }, android: { icon: "ic_camera" }, onPress: () => {} },
        ...(Platform.OS === "ios"
          ? [{ title: t("New chat"), ios: { icon: "plus" }, style: "prominent" as const, to: "/new-chat" as const }]
          : [more]),
      ],
    };
  },
  component: function Chats() {
    const chats = useChats();
    const router = useRouter();
    const t = useT();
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
      <View className="flex-1">
        <ScrollView className="flex-1">
          <ScrollViewContent>
            <FilterChips current={filter} counts={counts} />
            {archived > 0 && filter === "all" ? (
              <Link to="/chats/archived" className="flex-row px-4 py-2.5 gap-[18px]">
                <SmallIcon name={icon("archivebox")} size={20} />
                <Title weight="regular">{t("Archived")}</Title>
                <View className="flex-1" />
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

/** The filter chips. There is no native chip row on iOS, so these are drawn; Android's are drawn to match. */
function FilterChips({ current, counts }: { current: ChatFilter; counts: Record<ChatFilter, number | undefined> }) {
  const t = useT();
  const labels: Record<ChatFilter, string> = {
    all: t("All"),
    unread: t("Unread"),
    favorites: t("Favorites"),
    groups: t("Groups"),
  };
  return (
    <View className="flex-row gap-2 px-4 py-2 flex-wrap">
      {FILTERS.map((filter) => (
        <Chip
          key={filter}
          filter={filter}
          selected={filter === current}
          label={counts[filter] ? `${labels[filter]} ${counts[filter]}` : labels[filter]}
        />
      ))}
    </View>
  );
}

// The filter chips in StyleX: a faint fill that follows the colour scheme, teal once selected.
const chip = stylex.create({
  base: {
    paddingLeft: 14,
    paddingRight: 14,
    height: 32,
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: { default: "#0000000f", "@media (prefers-color-scheme: dark)": "#ffffff1f" },
  },
  selected: { backgroundColor: "#1f9d8b40" },
});

function Chip({ filter, label, selected }: { filter: ChatFilter; label: string; selected: boolean }) {
  const { colors } = useTheme();
  return (
    <Link
      to="/chats"
      search={filter === "all" ? {} : { filter }}
      replace
      {...stylex.props(chip.base, selected && chip.selected)}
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

/** The last message as the row shows it, with a group's sender. `body` is its text in the app's language. */
function preview(chat: ChatSummary, body: string): string {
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
  const t = useT();
  const listTime = useListTime();
  const compact = useExperiment("chat-list-density") === "compact";
  const body =
    chat.last.type === "photo"
      ? t("Photo")
      : chat.last.type === "voice"
        ? t("Voice message ({duration})", { duration: chat.last.text })
        : chat.last.text;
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
              title: t("Read"),
              icon: { ios: "message" },
              onPress: () => updateChat(chat.id, { unread: 0, mentioned: false }),
            }
          : { title: t("Unread"), icon: { ios: "message.badge" }, onPress: () => updateChat(chat.id, { unread: 1 }) },
        {
          title: chat.pinned ? t("Unpin") : t("Pin"),
          icon: { ios: chat.pinned ? "pin.slash" : "pin" },
          onPress: () => updateChat(chat.id, { pinned: !chat.pinned }),
        },
      ]}
      trailing={[
        {
          title: t("Archive"),
          icon: { ios: "archivebox" },
          color: "#8E8E93",
          onPress: () => updateChat(chat.id, { archived: true }),
        },
      ]}
    >
      <ContextMenu
        items={[
          {
            title: unread ? t("Mark as read") : t("Mark as unread"),
            icon: { ios: "message" },
            onPress: () => updateChat(chat.id, unread ? { unread: 0, mentioned: false } : { unread: 1 }),
          },
          {
            title: chat.pinned ? t("Unpin") : t("Pin"),
            icon: { ios: "pin" },
            onPress: () => updateChat(chat.id, { pinned: !chat.pinned }),
          },
          {
            title: chat.favorite ? t("Remove from Favorites") : t("Add to Favorites"),
            icon: { ios: "heart" },
            onPress: () => updateChat(chat.id, { favorite: !chat.favorite }),
          },
          { title: t("Archive"), icon: { ios: "archivebox" }, onPress: () => updateChat(chat.id, { archived: true }) },
        ]}
      >
        <AccessibleView
          gestureRecognizers={open}
          accessibilityRole="button"
          accessibilityLabel={t(
            "{name}, {count, plural, =0 {} one {# unread message,} other {# unread messages,}} {time}, {preview}",
            {
              name: chat.title,
              count: chat.unread,
              time: listTime(minutesSince(chat)),
              preview: preview(chat, body),
            },
          )}
          accessibilityHint={t("Opens the chat")}
          layout={{
            flexDirection: "row",
            paddingHorizontal: 16,
            paddingVertical: compact ? 4 : 8,
            gap: 12,
            alignItems: "center",
          }}
        >
          <Avatar image={chat.avatar} size={compact ? 44 : 56} ring={ring} />
          <View className="flex-1 gap-0.5">
            <View className="flex-row items-center gap-2">
              <View className="flex-1">
                <Title>{chat.title}</Title>
              </View>
              {unread ? (
                <Text fontSize={14} color={ACCENT} numberOfLines={1} iosRenderer="core-text">
                  {listTime(minutesSince(chat))}
                </Text>
              ) : (
                <Secondary size={14}>{listTime(minutesSince(chat))}</Secondary>
              )}
            </View>
            <View className="flex-row items-center gap-1 min-h-[22px]">
              {chat.last.author === "me" && chat.last.ticks !== "none" ? (
                <SmallIcon
                  name={icon(chat.last.ticks === "read" ? "checkmark.double" : "checkmark")}
                  color={chat.last.ticks === "read" ? 0x34b7f1ff : undefined}
                  size={14}
                />
              ) : null}
              {chat.last.type === "photo" ? <SmallIcon name={icon("camera.fill")} size={14} /> : null}
              {chat.last.type === "voice" ? <SmallIcon name={icon("mic.fill")} color={ACCENT} size={14} /> : null}
              <View className="flex-1">
                <Secondary>{preview(chat, body)}</Secondary>
              </View>
              {chat.mentioned ? <Badge>@</Badge> : null}
              {chat.unread > 0 ? <Badge>{badgeCount(chat.unread)}</Badge> : null}
              {chat.pinned && !unread ? <SmallIcon name={icon("pin.fill")} size={14} /> : null}
            </View>
          </View>
        </AccessibleView>
      </ContextMenu>
    </SwipeActions>
  );
}
