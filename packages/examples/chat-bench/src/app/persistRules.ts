import type { ChatSummary } from "./directory";

// How stored state is read back, kept free of native modules so unit tests can run it.

/** A chat's flags as the database keeps them. */
export interface ChatState {
  chatId: string;
  pinned: boolean;
  archived: boolean;
  favorite: boolean;
  unread: number;
  mentioned: boolean;
}

/** A stored JSON value, or undefined when it is missing or unreadable. */
export function parseStored(value: unknown): unknown {
  if (typeof value !== "string") return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** The directory's chats with their stored flags over the defaults. A state for an unknown chat is ignored. */
export function mergeChatState(chats: readonly ChatSummary[], states: readonly ChatState[]): ChatSummary[] {
  const byId = new Map(states.map((state) => [state.chatId, state]));
  return chats.map((chat) => {
    const state = byId.get(chat.id);
    if (state === undefined) return chat;
    return {
      ...chat,
      pinned: state.pinned,
      archived: state.archived,
      favorite: state.favorite,
      unread: Math.max(0, Math.trunc(state.unread)),
      mentioned: state.mentioned,
    };
  });
}

/** A SQL column as text: a string as it is, a number in decimal, anything else empty. */
export const columnText = (value: unknown): string =>
  typeof value === "string" ? value : typeof value === "number" || typeof value === "bigint" ? `${value}` : "";
