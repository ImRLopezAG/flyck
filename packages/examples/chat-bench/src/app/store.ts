import { useSyncExternalStore } from "react";
import { CHATS, type ChatSummary } from "./directory";

/** A tiny observable value for React: the chats' state that the list and actions change. */
function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const chats = createStore<readonly ChatSummary[]>(CHATS);

export const chatStore = chats;

export function useChats(): readonly ChatSummary[] {
  return useSyncExternalStore(chats.subscribe, chats.get);
}

/** Changes one chat's flags, such as pinning, archiving or reading it. */
export function updateChat(
  id: string,
  change: Partial<Pick<ChatSummary, "pinned" | "archived" | "unread" | "mentioned" | "favorite">>,
) {
  chats.set(chats.get().map((chat) => (chat.id === id ? { ...chat, ...change } : chat)));
}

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
export function visibleChats(all: readonly ChatSummary[], filter: ChatFilter, list?: ChatListId): ChatSummary[] {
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
    .sort((a, b) => (a.pinned === b.pinned ? a.minutesAgo - b.minutesAgo : a.pinned ? -1 : 1));
}

export const unreadChats = (all: readonly ChatSummary[]) =>
  all.filter((chat) => !chat.archived && chat.unread > 0).length;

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
