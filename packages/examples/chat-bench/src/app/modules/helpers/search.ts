import { spotlight } from "@flyck/spotlight";
import type { ChatSummary } from "../../../lib/directory";
import { getPreferences, setPreference } from "../../../lib/preferences";

// The chats in the system search: CoreSpotlight on iOS, an AppSearch corpus on Android. A result
// opens the conversation through router.openUrl, so sign-in and the lock still apply.

/**
 * Indexes every chat that is not archived, and removes a chat archived since it was indexed. Only
 * chats this app indexed are removed: removing one the index never had is an error AppSearch logs.
 */
export async function indexChats(chats: readonly ChatSummary[]) {
  const indexed = new Set(getPreferences().indexedChats);
  for (const chat of chats) {
    const target = { to: "/chats/$chatId" as const, params: { chatId: chat.id } };
    if (chat.archived) {
      if (!indexed.delete(chat.id)) continue;
      await spotlight.remove(target).catch(() => {});
    } else {
      indexed.add(chat.id);
      await spotlight
        .index({ ...target, title: chat.title, description: chat.last.type === "text" ? chat.last.text : undefined })
        .catch(() => {});
    }
  }
  setPreference("indexedChats", [...indexed].sort());
}

/** Removes every chat, as on sign-out. */
export async function clearChatIndex() {
  if (getPreferences().indexedChats.length === 0) return;
  await spotlight.removeAll().catch(() => {});
  setPreference("indexedChats", []);
}
