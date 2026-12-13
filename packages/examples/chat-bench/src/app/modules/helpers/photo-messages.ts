import { notificationImage } from "@flyck/notifications";
import type { Avatar, ChatSummary } from "../../../lib/directory";

// The data of a "photo-message" notification (chats/photo-message.notification.tsx), for the
// simulated arrivals and the Settings › Notifications test button. The app has no server: the
// photo is a stable web image, as a server's URL would be. The avatar is the sender's own, the one
// the chat list and the conversation notifications show.

/** The words the notification shows, in the app's language. */
export interface PhotoWords {
  photo: string;
  reply: string;
  placeholder: string;
  send: string;
}

/** Who sent the photo: the chat's person, or in a group the member who sent it. */
export interface PhotoSender {
  name: string;
  avatar: Avatar;
}

const PHOTOS = [10, 15, 28, 42, 57, 76];

/**
 * The notification data for a photo arriving in `chat` from `sender`; `index` picks the photo.
 * `avatar` is the sender's avatar as a URL the notification view draws (see `photoNotification`).
 */
export function photoMessage(
  chat: ChatSummary,
  sender: { name: string; avatar?: string },
  index: number,
  words: PhotoWords,
) {
  const group = chat.kind === "group";
  return {
    chatId: chat.id,
    chat: chat.title,
    ...(group ? { from: sender.name.split(" ")[0] } : {}),
    photo: `https://picsum.photos/id/${PHOTOS[index % PHOTOS.length]}/640/400`,
    ...(sender.avatar === undefined ? {} : { avatar: sender.avatar }),
    words: { photo: words.photo, reply: words.reply, placeholder: words.placeholder, send: words.send },
  };
}

/** `photoMessage` with the sender's bundled avatar turned into a URL the notification view draws. */
export async function photoNotification(chat: ChatSummary, sender: PhotoSender, index: number, words: PhotoWords) {
  const avatar = await notificationImage(sender.avatar);
  return photoMessage(chat, { name: sender.name, avatar }, index, words);
}
