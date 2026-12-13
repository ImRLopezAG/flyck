import { createStore, useSelector } from "flyck/store";
import { CHATS, type ChatSummary } from "./directory";

/** The chats' state that the list and actions change: a signal module over one store. */
export const chatStore = createStore<readonly ChatSummary[]>(CHATS);
const chats = { get: () => chatStore.state, set: (next: readonly ChatSummary[]) => chatStore.setState(() => next) };

export function useChats(): readonly ChatSummary[];
export function useChats<S>(select: (chats: readonly ChatSummary[]) => S, equal?: (a: S, b: S) => boolean): S;
export function useChats<S>(select?: (chats: readonly ChatSummary[]) => S, equal?: (a: S, b: S) => boolean) {
  return useSelector(chatStore, select ?? ((all: readonly ChatSummary[]) => all as S), { compare: equal });
}

/** Changes one chat's flags, such as pinning, archiving or reading it. */
export function updateChat(
  id: string,
  change: Partial<Pick<ChatSummary, "pinned" | "archived" | "unread" | "mentioned" | "favorite">>,
) {
  chats.set(chats.get().map((chat) => (chat.id === id ? { ...chat, ...change } : chat)));
}

/** A message the user sent, as the chats list previews it. */
export interface SentPreview {
  /** The stored message's id, so its ticks follow its status. */
  id: string;
  type: ChatSummary["last"]["type"];
  /** The text, or a voice message's length as "m:ss". */
  text: string;
}

/**
 * Shows a message the user just sent as the chat's newest in the list: its preview, the time it
 * was sent, and the chat read, as replying reads it. Every send goes through here, from the
 * composer and from a notification's Reply action alike.
 */
export function showSent(chatId: string, sent: SentPreview, at = Date.now()) {
  chats.set(
    chats.get().map((chat) =>
      chat.id === chatId
        ? {
            ...chat,
            last: { author: "me", type: sent.type, text: sent.text, ticks: "none" },
            lastId: sent.id,
            lastAt: at,
            minutesAgo: 0,
            unread: 0,
            mentioned: false,
          }
        : chat,
    ),
  );
}

/** Shows a sent message's new status as the list's ticks, while it is still the chat's newest. */
export function showSentStatus(id: string, status: "pending" | "sent" | "read" | "failed") {
  const ticks = status === "read" ? "read" : status === "sent" ? "sent" : "none";
  const chat = chats.get().find((entry) => entry.lastId === id);
  if (chat === undefined || chat.last.ticks === ticks) return;
  chats.set(chats.get().map((entry) => (entry === chat ? { ...chat, last: { ...chat.last, ticks } } : entry)));
}

/** Minutes before `now` that a chat's newest message arrived. */
export const minutesSince = (chat: ChatSummary, now = Date.now()) =>
  chat.lastAt === undefined ? chat.minutesAgo : Math.max(0, (now - chat.lastAt) / 60_000);

export function readAll() {
  chats.set(
    chats.get().map((chat) => (chat.unread === 0 && !chat.mentioned ? chat : { ...chat, unread: 0, mentioned: false })),
  );
}

export function resetChats() {
  chats.set(CHATS);
}

export const findChat = (id: string) => chats.get().find((chat) => chat.id === id);

export type ChatFilter = "all" | "unread" | "favorites" | "groups";

/** The user's own chat lists, shown in the Lists drawer under the built-in filters. */
export const CHAT_LISTS = [
  { id: "family", title: "Family", chats: ["family", "maya", "lena"] },
  { id: "work", title: "Work", chats: ["ilya", "book-club", "rafa"] },
] as const;
export type ChatListId = (typeof CHAT_LISTS)[number]["id"];

/**
 * The chats a filter chip, or one of the user's lists, shows: pinned first, then newest;
 * archived ones only in Archived.
 */
export function visibleChats(
  all: readonly ChatSummary[],
  filter: ChatFilter,
  list?: ChatListId,
  now = Date.now(),
): ChatSummary[] {
  const members: readonly string[] | undefined = CHAT_LISTS.find((entry) => entry.id === list)?.chats;
  return all
    .filter((chat) => !chat.archived)
    .filter((chat) => members === undefined || members.includes(chat.id))
    .filter((chat) =>
      filter === "unread"
        ? chat.unread > 0 || chat.mentioned
        : filter === "favorites"
          ? chat.favorite
          : filter === "groups"
            ? chat.kind === "group"
            : true,
    )
    .sort((a, b) => (a.pinned === b.pinned ? minutesSince(a, now) - minutesSince(b, now) : a.pinned ? -1 : 1));
}

export const unreadChats = (all: readonly ChatSummary[]) =>
  all.filter((chat) => !chat.archived && chat.unread > 0).length;

/** How many chats have unread messages, recomputed only when the chats change. */
export const unreadCount = createStore(() => unreadChats(chatStore.state));

export const archivedChats = (all: readonly ChatSummary[]) => all.filter((chat) => chat.archived).length;

/** "99+" past 99, as the badge shows it. */
export const badgeCount = (count: number) => (count > 99 ? "99+" : String(count));

/** The words `listTime` uses, so the screen can pass them translated. */
export interface TimeWords {
  yesterday: string;
  /** Sunday first, as Date.getDay counts. */
  weekdays: readonly string[];
}

export const ENGLISH_TIME_WORDS: TimeWords = {
  yesterday: "Yesterday",
  weekdays: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};

/** The list's time: "14:05" today, "Yesterday", a weekday this week, else a date. */
export function listTime(minutesAgo: number, now = Date.now(), words: TimeWords = ENGLISH_TIME_WORDS): string {
  const then = new Date(now - minutesAgo * 60_000);
  const today = new Date(now);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const pad = (value: number) => String(value).padStart(2, "0");
  if (then.getTime() >= startOfToday) return `${pad(then.getHours())}:${pad(then.getMinutes())}`;
  const days = Math.ceil((startOfToday - then.getTime()) / 86_400_000);
  if (days <= 1) return words.yesterday;
  if (days < 7) return words.weekdays[then.getDay()]!;
  return `${then.getDate()}/${then.getMonth() + 1}/${String(then.getFullYear()).slice(2)}`;
}
