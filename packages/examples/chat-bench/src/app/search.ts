import { spotlight } from "@flyck/spotlight";
import type { ChatSummary } from "./directory";

// The chats in the system search: CoreSpotlight on iOS, an AppSearch corpus on Android. A result
// opens the conversation through router.openUrl, so sign-in and the lock still apply.

/** Indexes every chat that is not archived, and removes the archived ones. */
export async function indexChats(chats: readonly ChatSummary[]) {
  for (const chat of chats) {
    const target = { to: "/chats/$chatId" as const, params: { chatId: chat.id } };
    if (chat.archived) await spotlight.remove(target).catch(() => {});
    else {
      await spotlight
        .index({ ...target, title: chat.title, description: chat.last.type === "text" ? chat.last.text : undefined })
        .catch(() => {});
    }
  }
}

/** Removes every chat, as on sign-out. */
export const clearChatIndex = () => spotlight.removeAll().catch(() => {});
