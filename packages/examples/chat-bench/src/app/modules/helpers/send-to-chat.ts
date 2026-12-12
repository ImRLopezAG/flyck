import type { PickedMedia } from "flyck/device";

// Sending into a chat from outside the chats tab: "Share to…" and the attach sheet. The chats
// feature registers how a send reaches a conversation when the app starts (see
// _tabs/chats/modules/hooks/chats-background.ts), so these screens never import it.

/** The words an upload's Live Activity shows, in the app's language. */
export interface UploadWords {
  title: string;
  photo: string;
  video: string;
}

export interface ChatSender {
  /** Sends a text to the chat, shown at once as pending. */
  text(chatId: string, text: string): void;
  /** Uploads picked photos and videos into the chat, then sends them. */
  media(chatId: string, picked: readonly PickedMedia[], words: UploadWords): void;
}

let sender: ChatSender | undefined;

/** Called once by the chats feature as the app starts. */
export function provideChatSender(chats: ChatSender) {
  sender = chats;
}

function chats(): ChatSender {
  if (sender === undefined) throw new Error("flyck-chat: the chats feature has not registered its sender");
  return sender;
}

export const sendTextToChat = (chatId: string, text: string) => chats().text(chatId, text);

export const sendMediaToChat = (chatId: string, picked: readonly PickedMedia[], words: UploadWords) =>
  chats().media(chatId, picked, words);
