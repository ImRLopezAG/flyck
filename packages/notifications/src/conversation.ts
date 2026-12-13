import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import type {
  NativeConversation,
  NativeConversationMessage,
  NativeConversationPerson,
} from "./specs/Notifications.nitro";

/**
 * A picture for a notification: a bundled image (`import avatar from "./maya.png"`), a file path
 * or `file://` URL, an `https://` URL (downloaded off the main thread, without the picture when it
 * fails), or a `data:` URL.
 */
export type NotificationImage = string | ImageLoader;

/** Someone who writes in a conversation. `id` stays the same across notifications. */
export interface ConversationPerson {
  id: string;
  name: string;
  avatar?: NotificationImage;
}

/** One message of a conversation notification. */
export interface ConversationMessage {
  text: string;
  /** When it was sent; now when left out. */
  at?: Date | number;
  /** Who wrote it; `"me"` for the user's own messages, such as a reply sent from elsewhere. */
  sender: ConversationPerson | "me";
}

/**
 * Shows the notification as a conversation: on Android a messaging-style notification in the
 * shade's Conversations section, backed by a conversation shortcut; on iOS a communication
 * notification with the sender's picture.
 */
export interface NotificationConversation {
  /** Stays the same for the chat: it names the Android shortcut and the iOS thread. */
  id: string;
  /** The group's name. Required with `isGroup`. */
  title?: string;
  isGroup?: boolean;
  /** The group's picture. */
  avatar?: NotificationImage;
  /**
   * The new messages, oldest first. They are added to what the conversation's notification shows
   * already, so pass only what arrived since the last one.
   */
  messages: readonly ConversationMessage[];
  /** The user, shown beside their replies; "You" when left out. */
  me?: { name: string; avatar?: NotificationImage };
}

const fail = (message: string): never => {
  throw new Error(`flyck: ${message}`);
};

const isLoader = (value: unknown): value is ImageLoader =>
  typeof value === "object" && value !== null && typeof (value as ImageLoader).loadImage === "function";

/** Avatars sent to the native side are at most this many pixels wide. */
const AVATAR_SIZE = 192;

/** A bundled image as a `data:` URL the native side reads; strings pass through. */
async function imageUrl(image: NotificationImage | undefined, path: string): Promise<string | undefined> {
  if (image === undefined) return undefined;
  if (typeof image === "string") {
    if (image === "") fail(`${path} must not be empty.`);
    return image;
  }
  if (!isLoader(image)) return fail(`${path} must be a string or an imported image.`);
  try {
    let loaded = await image.loadImage();
    const side = Math.max(loaded.width, loaded.height);
    if (side > AVATAR_SIZE) {
      const scale = AVATAR_SIZE / side;
      loaded = await loaded.resizeAsync(Math.round(loaded.width * scale), Math.round(loaded.height * scale));
    }
    const base64 = await loaded.toBase64Async("png");
    return base64.startsWith("data:") ? base64 : `data:image/png;base64,${base64}`;
  } catch (error) {
    // The notification still shows, with the system's placeholder.
    console.warn(`flyck: could not read ${path}; the notification shows without it.`, error);
    return undefined;
  }
}

/**
 * A picture as a URL a `*.notification.tsx` view's `<Image src>` can draw: a bundled image becomes
 * a small `data:` URL, as conversation avatars do, and a string is returned as it is. Undefined
 * when the picture can't be read, so the view leaves it out.
 *
 * ```ts
 * const avatar = await notificationImage(chat.avatar);
 * await notify({ from: "photo-message", data: { chatId, avatar, photo } });
 * ```
 */
export function notificationImage(image: NotificationImage | undefined): Promise<string | undefined> {
  return imageUrl(image, "notificationImage");
}

async function person(
  value: { id?: string; name: string; avatar?: NotificationImage },
  id: string,
  path: string,
): Promise<NativeConversationPerson> {
  if (typeof value.name !== "string" || value.name.trim() === "") fail(`${path}.name must not be empty.`);
  const avatar = await imageUrl(value.avatar, `${path}.avatar`);
  return { id, name: value.name, ...(avatar === undefined ? {} : { avatar }) };
}

/** Checks a conversation and maps it to the native shape, reading bundled images. */
export async function nativeConversation(
  conversation: NotificationConversation,
  now = Date.now(),
): Promise<NativeConversation> {
  const { id, title, isGroup = false, avatar, messages, me } = conversation;
  if (typeof id !== "string" || id.trim() === "") fail("a notification's conversation.id must not be empty.");
  if (title !== undefined && (typeof title !== "string" || title.trim() === "")) {
    fail("a notification's conversation.title must not be empty.");
  }
  if (isGroup && title === undefined) fail("a group conversation needs a title.");
  if (!Array.isArray(messages) || messages.length === 0) {
    fail("a notification's conversation needs at least one message.");
  }
  // One read per distinct picture: a sender often writes several of the messages.
  const people = new Map<string, Promise<NativeConversationPerson>>();
  const mapped = await Promise.all(
    messages.map(async (message, index): Promise<NativeConversationMessage> => {
      const path = `conversation.messages[${index}]`;
      if (typeof message.text !== "string" || message.text === "") fail(`${path}.text must not be empty.`);
      const at = message.at === undefined ? now : typeof message.at === "number" ? message.at : message.at.getTime();
      if (!Number.isFinite(at)) fail(`${path}.at must be a valid date.`);
      if (message.sender === "me") return { text: message.text, at };
      const sender = message.sender;
      if (typeof sender !== "object" || sender === null) return fail(`${path}.sender must be a person or "me".`);
      if (typeof sender.id !== "string" || sender.id === "") fail(`${path}.sender.id must not be empty.`);
      let found = people.get(sender.id);
      if (found === undefined) {
        found = person(sender, sender.id, `${path}.sender`);
        people.set(sender.id, found);
      }
      return { text: message.text, at, sender: await found };
    }),
  );
  const groupAvatar = await imageUrl(avatar, "conversation.avatar");
  return {
    id,
    isGroup,
    ...(title === undefined ? {} : { title }),
    ...(groupAvatar === undefined ? {} : { avatar: groupAvatar }),
    ...(me === undefined ? {} : { me: await person(me, "me", "conversation.me") }),
    messages: mapped,
  };
}

/**
 * The title and body a conversation shows where the platform has no conversation style, such as
 * an older Android or a notification without the iOS entitlement.
 */
export function conversationText(conversation: NativeConversation): { title: string; body: string } {
  const last = conversation.messages.at(-1)!;
  const name = last.sender?.name ?? conversation.me?.name ?? "You";
  if (conversation.isGroup) return { title: conversation.title!, body: `${name}: ${last.text}` };
  const other = conversation.messages.findLast((message) => message.sender !== undefined)?.sender?.name;
  return { title: conversation.title ?? other ?? name, body: last.text };
}

/** The notification id a conversation's notification gets when `schedule` is given none. */
export const conversationNotificationId = (conversationId: string) => `conversation:${conversationId}`;
