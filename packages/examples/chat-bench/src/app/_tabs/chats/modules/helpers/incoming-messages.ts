import { notify, schedule } from "@flyck/notifications";
import { permissions } from "@flyck/permissions";
import { conversationMessages } from "./conversation";
import { photoNotification } from "../../../../modules/helpers/photo-messages";
import { ME, person } from "../../../../../lib/directory";
import { getPreferences } from "../../../../../lib/preferences";
import { chatStore, updateChat } from "../../../../../lib/store";

// Messages from the other chats, simulated: the app has no server. Every so often one arrives in
// a chat other than the benchmark conversation (which receives its own every second while open):
// its unread count goes up and, with notifications on and allowed, a message notification shows:
// a conversation with the sender's name and picture (Android's Conversations section, an iOS
// communication notification), whose Reply sends through the outbox (see the conversation
// route's onAction) and then shows in the notification as the user's message. Every third
// arrival is a photo instead: it shows through chats/photo-message.notification.tsx, whose
// expanded view draws the photo (see app/modules/helpers/photo-messages.ts).

/** The words a notification shows, in the app's language, given by useChatsBackground (hooks/chats-background.ts). */
export interface IncomingWords {
  reply: string;
  placeholder: string;
  send: string;
  photo: string;
}

/** How often a message arrives in another chat, in milliseconds; tests and the harness change it. */
export const incomingTiming = { firstMs: 25_000, everyMs: 90_000 };

let timer: ReturnType<typeof setTimeout> | undefined;
let replayed = 0;

/** The next text someone else wrote in the generated conversation, as a stand-in body. */
function nextText(): string {
  const all = conversationMessages();
  for (let scanned = 0; scanned < all.length; scanned++) {
    const message = all[(replayed++ * 37) % all.length]!;
    if (message.author === "them" && message.type === "text" && message.text !== undefined) return message.text;
  }
  return "";
}

let arrivals = 0;

/**
 * Delivers one simulated message to `chatId` (or a random chat) now: a photo every third time, or
 * when `kind` asks for one. Resolves to the chat's id.
 */
export async function deliverIncoming(
  words: IncomingWords,
  chatId?: string,
  kind?: "text" | "photo",
): Promise<string | undefined> {
  const chats = chatStore.get().filter((chat) => chat.benchmark !== true && !chat.archived);
  const chat =
    chatId === undefined ? chats[Math.floor(Math.random() * chats.length)] : chats.find((c) => c.id === chatId);
  if (chat === undefined) return undefined;
  updateChat(chat.id, { unread: chat.unread + 1 });
  const preferences = getPreferences();
  const wanted = chat.kind === "group" ? preferences.groupNotifications : preferences.messageNotifications;
  if (!wanted) return chat.id;
  const status = await permissions.check("notifications").catch(() => "denied");
  if (status !== "granted") return chat.id;
  // A group's message comes from one of its members, in turn; a direct chat's from its person.
  const from =
    chat.kind === "group" ? person(chat.members[replayed % Math.max(chat.members.length, 1)] ?? "") : person(chat.id);
  const sender = from === undefined ? { id: chat.id, name: chat.title, avatar: chat.avatar } : from;
  if (kind === "photo" || (kind === undefined && ++arrivals % 3 === 0)) {
    const data = await photoNotification(chat, sender, replayed++, words);
    await notify({ from: "photo-message", data }).catch(() => {});
    return chat.id;
  }
  await schedule({
    to: "/chats/$chatId",
    params: { chatId: chat.id },
    channel: "messages",
    conversation: {
      id: chat.id,
      ...(chat.kind === "group" ? { title: chat.title, isGroup: true, avatar: chat.avatar } : {}),
      messages: [{ text: nextText() || "…", sender: { id: sender.id, name: sender.name, avatar: sender.avatar } }],
      me: { name: ME.name, avatar: ME.avatar },
    },
    actions: [
      { id: "reply", title: words.reply, textInput: { placeholder: words.placeholder, buttonTitle: words.send } },
    ],
  }).catch(() => {});
  return chat.id;
}

/** Starts the simulated arrivals; returns a function that stops them. */
export function startIncomingMessages(words: () => IncomingWords): () => void {
  const tick = (delay: number) => {
    timer = setTimeout(() => {
      void deliverIncoming(words());
      tick(incomingTiming.everyMs);
    }, delay);
  };
  tick(incomingTiming.firstMs);
  return () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
}
