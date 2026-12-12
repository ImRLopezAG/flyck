import type { ChatSummary } from "../../../lib/directory";

// The data of a "photo-message" notification (chats/photo-message.notification.tsx), for the
// simulated arrivals and the Settings › Notifications test button. The app has no server: the
// photo and avatar are stable web images, as a server's URLs would be.

/** The words the notification shows, in the app's language. */
export interface PhotoWords {
  photo: string;
  reply: string;
  placeholder: string;
  send: string;
}

const PHOTOS = [10, 15, 28, 42, 57, 76];
const AVATARS = [64, 65, 91, 177, 338, 433];

/** The notification data for a photo arriving in `chat` from `sender`; `index` picks the photo. */
export function photoMessage(chat: ChatSummary, sender: string, index: number, words: PhotoWords) {
  const group = chat.kind === "group";
  return {
    chatId: chat.id,
    chat: chat.title,
    ...(group ? { from: sender.split(" ")[0] } : {}),
    photo: `https://picsum.photos/id/${PHOTOS[index % PHOTOS.length]}/640/400`,
    avatar: `https://picsum.photos/id/${AVATARS[(group ? sender : chat.id).length % AVATARS.length]}/96/96`,
    words: { photo: words.photo, reply: words.reply, placeholder: words.placeholder, send: words.send },
  };
}
