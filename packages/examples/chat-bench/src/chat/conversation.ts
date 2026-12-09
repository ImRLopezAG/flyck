import { TextMetrics } from "app-textmetrics";
import { MESSAGES_JSON } from "../generated/messages";
import { ChatController } from "./controller";
import { ChatEngine, type ChatEngineOptions, type Message } from "./engine";
import { wallNow } from "./format";
import { chatLayout, FONT_SIZE } from "./metrics";

/** The one conversation in the app. */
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

function createChat(options: Partial<ChatEngineOptions> = {}) {
  const native = textMetrics();
  const engine = new ChatEngine({
    messages: conversationMessages(),
    layout: chatLayout(native.windowWidth),
    measure: (texts, width) => native.heights(texts, FONT_SIZE, width),
    now: () => wallNow(),
    ...options,
  });
  return new ChatController(engine);
}

/** The conversation's controller, made on first use. Only the newest window is prepared then. */
export function chat(): ChatController {
  current ??= createChat();
  return current;
}

/** Starts the conversation over, for tests: a fresh window, optionally with other page sizes. */
export function resetChat(options?: Partial<ChatEngineOptions>): ChatController {
  current = createChat(options);
  return current;
}
