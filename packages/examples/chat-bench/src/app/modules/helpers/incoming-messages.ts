import { notify, schedule } from "@flyck/notifications";
import { permissions } from "@flyck/permissions";
import { conversationMessages } from "./conversation";
import { person } from "../../../lib/directory";
import { getPreferences } from "../../../lib/preferences";
import { chatStore, updateChat } from "../../../lib/store";

// Messages from the other chats, simulated: the app has no server. Every so often one arrives in
// a chat other than the benchmark conversation (which receives its own every second while open):
// its unread count goes up and, with notifications on and allowed, a local notification shows
// with a Reply action that sends through the outbox (see the conversation route's onAction).
// Every third arrival is a photo: it shows through chats/photo-message.notification.tsx, whose
// expanded view draws the photo; the others keep the system's standard look.

/** The words a notification shows, in the app's language, given by the root. */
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
let arrivals = 0;

/** A photo a server would send: stable web images, by number. */
const photoUrl = (index: number) => `https://picsum.photos/id/${[10, 15, 28, 42, 57, 76][index % 6]}/640/400`;
const avatarUrl = (id: string) => `https://picsum.photos/id/${[64, 65, 91, 177, 338, 433][id.length % 6]}/96/96`;

/** The next text someone else wrote in the generated conversation, as a stand-in body. */
function nextText(): string {
  const all = conversationMessages();
  for (let scanned = 0; scanned < all.length; scanned++) {
    const message = all[(replayed++ * 37) % all.length]!;
    if (message.author === "them" && message.type === "text" && message.text !== undefined) return message.text;
  }
  return "";
}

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
  const sender = chat.kind === "group" ? person(chat.members[0] ?? "")?.name.split(" ")[0] : undefined;
  if (kind === "photo" || (kind === undefined && ++arrivals % 3 === 0)) {
    await notify({
      from: "photo-message",
      data: {
        chatId: chat.id,
        chat: chat.title,
        ...(sender === undefined ? {} : { from: sender }),
        photo: photoUrl(replayed++),
        avatar: avatarUrl(chat.kind === "group" ? (chat.members[0] ?? chat.id) : chat.id),
        words,
      },
    }).catch(() => {});
    return chat.id;
  }
  const text = nextText();
  await schedule({
    title: chat.title,
    body: sender === undefined ? text : `${sender}: ${text}`,
    to: "/chats/$chatId",
    params: { chatId: chat.id },
    channel: "messages",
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
