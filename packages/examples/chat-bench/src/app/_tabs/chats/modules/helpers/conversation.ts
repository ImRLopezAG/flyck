import { countSend } from "./review";
import { TextMetrics } from "app-textmetrics";
import { MESSAGES_JSON } from "../../../../../generated/messages";
import { ChatController } from "./controller";
import { ChatEngine, type ChatEngineOptions, type Message, type RestoredMessage } from "./engine";
import { wallNow } from "./format";
import { chatLayout, FONT_SIZES } from "./metrics";
import { getPreferences, onPreferencesChange } from "../../../../../lib/preferences";
import { storedMessages } from "../../../../../lib/persist";
import { failMessage, onMessageStatus, retry, sendText, sendVoice, type VoiceNote } from "../store/outbox";
import { onUploadProgress, uploadMedia } from "./uploads";
import type { UploadWords } from "../../../../modules/helpers/send-to-chat";
import type { PickedMedia } from "flyck/device";

/** The benchmark conversation: 10,000 messages with Maya. */
export const CONTACT = { id: "maya", name: "Maya Torres", status: "online" } as const;

let metrics: TextMetrics | undefined;
let messages: readonly Message[] | undefined;
let current: ChatController | undefined;

/** The conversation file, parsed on the phone the first time it is needed, like a local database. */
export function conversationMessages(): readonly Message[] {
  messages ??= JSON.parse(MESSAGES_JSON) as Message[];
  return messages;
}

export function textMetrics(): TextMetrics {
  metrics ??= new TextMetrics();
  return metrics;
}

/** The messages' text size from Settings › Appearance › Font size. */
const fontSize = () => FONT_SIZES[getPreferences().fontSize] ?? FONT_SIZES.medium;

function createChat(options: Partial<ChatEngineOptions> = {}) {
  const native = textMetrics();
  const size = fontSize();
  const engine = new ChatEngine({
    messages: conversationMessages(),
    layout: chatLayout(native.windowWidth, size),
    measure: (texts, width) => native.heights(texts, size, width),
    measureRich: (texts, width) => native.richSizes(texts, size, width),
    now: () => wallNow(),
    ...options,
  });
  return new ChatController(engine);
}

/** Which list row shows each message the user sent, by stored id, per chat. */
const sentRows = new WeakMap<ChatController, Map<string, number>>();
const sentText = new Map<string, { chatId: string; text: string }>();
/** Settles once a chat's stored messages are shown, so new ones go after them. */
const restored = new WeakMap<ChatController, Promise<void>>();

onMessageStatus((id, status) => {
  for (const controller of [current, ...others.values()]) {
    const row = controller === undefined ? undefined : sentRows.get(controller)?.get(id);
    if (row !== undefined) controller!.setStatus(row, status);
  }
});

/** Shows the messages the user sent in this chat before, with their statuses, after its history. */
function restoreSent(controller: ChatController, chatId: string) {
  const rows = new Map<string, number>();
  sentRows.set(controller, rows);
  const done = storedMessages(chatId).then(
    (stored) => {
      const backlog = new Map<string, RestoredMessage>();
      for (const message of stored) {
        if (rows.has(message.id) || backlog.has(message.id)) continue;
        sentText.set(message.id, { chatId, text: message.text });
        const voice =
          message.kind === "voice" && message.mediaUri !== undefined
            ? { path: message.mediaUri, durationMs: message.durationMs ?? 0, waveform: message.waveform ?? [] }
            : undefined;
        const media =
          message.mediaUri === undefined || voice !== undefined
            ? undefined
            : {
                path: message.mediaUri,
                width: message.width ?? 0,
                height: message.height ?? 0,
                video: message.kind === "video",
              };
        backlog.set(message.id, {
          text: message.text,
          options: {
            status: message.status,
            at: message.createdAt,
            ...(media === undefined ? {} : { media }),
            ...(voice === undefined ? {} : { voice }),
          },
        });
      }
      for (const [id, row] of controller.restoreSent(backlog)) rows.set(id, row);
    },
    (error: unknown) => console.warn("flyck-chat: could not show the sent messages", error),
  );
  restored.set(controller, done);
}

/** Sends a text from the composer: shown at once as pending, then updated as the outbox goes. */
export function send(controller: ChatController, chatId: string, text: string) {
  countSend();
  void (restored.get(controller) ?? Promise.resolve()).then(() => {
    const row = controller.add(true, text, { status: "pending" });
    void sendText(chatId, text).then((message) => {
      sentText.set(message.id, { chatId, text });
      sentRows.get(controller)?.set(message.id, row);
    });
  });
}

/**
 * Sends a recorded voice message: shown at once as pending, stored with its waveform, then sent
 * through the outbox like a text.
 */
export function sendVoiceNote(controller: ChatController, chatId: string, voice: VoiceNote) {
  countSend();
  void (restored.get(controller) ?? Promise.resolve()).then(() => {
    const row = controller.add(true, "", {
      status: "pending",
      voice: { path: voice.uri, durationMs: voice.durationMs, waveform: voice.waveform },
    });
    void sendVoice(chatId, voice).then((message) => {
      sentText.set(message.id, { chatId, text: "" });
      sentRows.get(controller)?.set(message.id, row);
    });
  });
}

onUploadProgress(({ id, progress }) => {
  for (const controller of [current, ...others.values()]) {
    const row = controller === undefined ? undefined : sentRows.get(controller)?.get(id);
    if (row !== undefined) controller!.setProgress(row, progress);
  }
});

/**
 * Sends photos and videos the user picked: each shows at once with its upload's progress, then
 * goes out through the outbox. A failed upload marks the bubble failed.
 */
export function sendPicked(
  controller: ChatController,
  chatId: string,
  picked: readonly PickedMedia[],
  words: UploadWords,
) {
  void (restored.get(controller) ?? Promise.resolve()).then(async () => {
    for (const media of picked) {
      let id: string | undefined;
      await uploadMedia(chatId, media, words, (message) => {
        id = message.id;
        const row = controller.add(true, "", {
          status: "pending",
          progress: 0,
          media: {
            path: message.mediaUri!,
            width: message.width ?? 0,
            height: message.height ?? 0,
            video: message.kind === "video",
          },
        });
        sentRows.get(controller)?.set(message.id, row);
        sentText.set(message.id, { chatId, text: "" });
      }).catch(() => {
        if (id !== undefined) failMessage(id);
      });
    }
  });
}

/** Sends a failed message again. `row` is the list row the user picked. */
export function retrySent(controller: ChatController, row: number) {
  for (const [id, shown] of sentRows.get(controller) ?? []) {
    const message = sentText.get(id);
    if (shown === row && message !== undefined) void retry({ id, ...message });
  }
}

/** The conversation's controller, made on first use. Only the newest window is prepared then. */
export function chat(): ChatController {
  if (current === undefined) {
    current = createChat();
    restoreSent(current, CONTACT.id);
  }
  return current;
}

const others = new Map<string, ChatController>();

// Heights are measured at the text size: a new size starts every conversation over, at the end.
let shownSize = fontSize();
onPreferencesChange(() => {
  if (fontSize() === shownSize) return;
  shownSize = fontSize();
  current = undefined;
  others.clear();
});

/**
 * A conversation's controller. The benchmark chat is the whole file; every other chat replays a
 * short stretch of it, picked by the chat's id, and receives nothing on its own.
 */
export function chatFor(id: string): ChatController {
  if (id === CONTACT.id) return chat();
  let controller = others.get(id);
  if (controller === undefined) {
    const all = conversationMessages();
    let seed = 0;
    for (const char of id) seed = (seed * 31 + char.charCodeAt(0)) % 9000;
    controller = createChat({ messages: all.slice(seed, seed + 120), initial: 120 });
    controller.autoIncoming = false;
    others.set(id, controller);
    restoreSent(controller, id);
  }
  return controller;
}

/** Starts the conversation over, for tests: a fresh window, optionally with other page sizes. */
export function resetChat(options?: Partial<ChatEngineOptions>): ChatController {
  current = createChat(options);
  sentRows.set(current, new Map());
  return current;
}
