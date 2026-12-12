import { QueryClient } from "@tanstack/query-core";
import { createOutbox } from "@flyck/db";
import type { SendStatus } from "../helpers/engine";
import { wallNow } from "../helpers/format";
import { deliver } from "../helpers/mock-server";
import { insertMessage, setMessageStatus, type StoredMessage } from "../../../lib/persist";
import { getPreferences } from "../../../lib/preferences";
import { showSent, showSentStatus } from "../../../lib/store";
import { duration } from "../helpers/format";

// Sending: a message is written to the database as pending, then goes through the outbox. While
// offline the send waits in flyck's paused-mutation queue, which survives the app being killed,
// and goes out in order when the network returns. Each change of status is stored and shown as
// the bubble's ticks: a clock while pending, grey ticks once sent, accent ticks once read, a red
// mark when the server refused it.

export const queryClient = new QueryClient();
// Mounted, the client follows the network: paused sends resume when it comes back, even before
// the router (which also mounts it) exists, as in device harnesses.
queryClient.mount();

const statusListeners = new Set<(id: string, status: SendStatus) => void>();

/** Calls `listener` with each sent message's new status. Returns a function that stops. */
export function onMessageStatus(listener: (id: string, status: SendStatus) => void) {
  statusListeners.add(listener);
  return () => void statusListeners.delete(listener);
}

function changeStatus(id: string, status: SendStatus) {
  void setMessageStatus(id, status);
  showSentStatus(id, status);
  for (const listener of statusListeners) listener(id, status);
}

/** What the outbox stores for a send: JSON data only. */
export interface OutgoingMessage {
  id: string;
  chatId: string;
  text: string;
  /** An uploaded photo or video. */
  mediaUri?: string;
}

/** How long after a send the other side reads it, while read receipts are on. */
export const READ_AFTER_MS = 1500;

const outbox = createOutbox({
  queryClient,
  id: "flyck-chat",
  handlers: {
    sendMessage: async (message: OutgoingMessage, { meta }) => {
      // The stored mutation's id survives retries and restarts: the server's idempotency key.
      const key = meta?.offlineMutationId;
      await deliver(message, typeof key === "string" || typeof key === "number" ? `${key}` : message.id);
      changeStatus(message.id, "sent");
      // The other side reads it a moment later; with read receipts off, the ticks stay grey.
      if (getPreferences().readReceipts) setTimeout(() => changeStatus(message.id, "read"), READ_AFTER_MS);
    },
  },
  onError: (_error, { value }) => changeStatus((value as OutgoingMessage).id, "failed"),
});

let counter = 0;
const newId = () =>
  `m-${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Stores a text as pending and queues it. Returns what was stored, so the screen can show it. */
export async function sendText(chatId: string, text: string): Promise<StoredMessage> {
  const message: StoredMessage = { id: newId(), chatId, kind: "text", text, createdAt: wallNow(), status: "pending" };
  showSent(chatId, { id: message.id, type: "text", text });
  await insertMessage(message);
  await outbox.enqueue("sendMessage", { id: message.id, chatId, text });
  return message;
}

/** What a voice message carries: the recorded file, its length and its waveform. */
export interface VoiceNote {
  uri: string;
  durationMs: number;
  waveform: number[];
}

/**
 * Stores a recorded voice message as pending and queues it, as a text is sent. Returns what was
 * stored, so the screen can show it.
 */
export async function sendVoice(chatId: string, voice: VoiceNote): Promise<StoredMessage> {
  const message: StoredMessage = {
    id: newId(),
    chatId,
    kind: "voice",
    text: "",
    mediaUri: voice.uri,
    durationMs: Math.round(voice.durationMs),
    waveform: voice.waveform,
    createdAt: wallNow(),
    status: "pending",
  };
  showSent(chatId, { id: message.id, type: "voice", text: duration(Math.round(voice.durationMs / 1000)) });
  await insertMessage(message);
  await outbox.enqueue("sendMessage", { id: message.id, chatId, text: "", mediaUri: voice.uri });
  return message;
}

/** Marks a message failed, such as a photo whose upload stopped. */
export const failMessage = (id: string) => changeStatus(id, "failed");

/** Sends an uploaded photo or video through the outbox, as a text is sent. */
export async function sendMedia(message: StoredMessage) {
  await outbox.enqueue("sendMessage", {
    id: message.id,
    chatId: message.chatId,
    text: message.text,
    ...(message.mediaUri === undefined ? {} : { mediaUri: message.mediaUri }),
  });
}

/** Sends a failed message again, as a new attempt through the outbox. */
export async function retry(message: Pick<StoredMessage, "id" | "chatId" | "text">) {
  changeStatus(message.id, "pending");
  await outbox.enqueue("sendMessage", { id: message.id, chatId: message.chatId, text: message.text });
}
