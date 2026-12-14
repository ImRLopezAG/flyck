// The conversation's state, outside React: messages, the reply streaming now, Stop and Retry. The
// screen reads it with useSyncExternalStore; tests drive it directly.

import { readReply, type ChatProvider, type ProviderAttachment, type ProviderMessage } from "./stream";

export type ChatStatus = "idle" | "streaming" | "error";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  attachments: readonly ProviderAttachment[];
  /** An assistant reply: streaming, finished, stopped by the user, or failed. */
  state: "streaming" | "done" | "stopped" | "failed";
  error?: string;
  replyTo?: string;
}

export interface ChatSnapshot {
  messages: readonly ChatMessage[];
  status: ChatStatus;
  /** Files picked for the next message. */
  draftAttachments: readonly ProviderAttachment[];
}

/** The most files one message carries. */
export const MAX_ATTACHMENTS = 4;

let nextId = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(nextId++).toString(36)}`;

export class ChatSession {
  private snapshot: ChatSnapshot;
  private listeners = new Set<() => void>();
  private controller: AbortController | undefined;

  constructor(
    private provider: ChatProvider,
    initial: readonly ChatMessage[] = [],
  ) {
    this.snapshot = { messages: initial, status: "idle", draftAttachments: [] };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ChatSnapshot => this.snapshot;

  setProvider(provider: ChatProvider): void {
    this.provider = provider;
  }

  private set(next: Partial<ChatSnapshot>) {
    this.snapshot = { ...this.snapshot, ...next };
    for (const listener of this.listeners) listener();
  }

  private patch(id: string, change: Partial<ChatMessage>) {
    this.set({
      messages: this.snapshot.messages.map((message) => (message.id === id ? { ...message, ...change } : message)),
    });
  }

  /** Adds picked files to the draft, up to `MAX_ATTACHMENTS`; returns how many were left out. */
  attach(files: readonly ProviderAttachment[]): number {
    const room = MAX_ATTACHMENTS - this.snapshot.draftAttachments.length;
    const taken = files.slice(0, Math.max(0, room));
    if (taken.length > 0) this.set({ draftAttachments: [...this.snapshot.draftAttachments, ...taken] });
    return files.length - taken.length;
  }

  detach(uri: string): void {
    this.set({ draftAttachments: this.snapshot.draftAttachments.filter((file) => file.uri !== uri) });
  }

  /** Whether `text` and the draft's files make a message that can go now. */
  canSend(text: string): boolean {
    return this.snapshot.status !== "streaming" && (text.trim() !== "" || this.snapshot.draftAttachments.length > 0);
  }

  /** Sends the text and the draft's files, and streams the reply. */
  send(text: string): Promise<void> {
    if (!this.canSend(text)) return Promise.resolve();
    const message: ChatMessage = {
      id: newId("user"),
      role: "user",
      text: text.trim(),
      attachments: this.snapshot.draftAttachments,
      state: "done",
    };
    this.set({ messages: [...this.snapshot.messages, message], draftAttachments: [] });
    return this.reply();
  }

  /** Stops the reply streaming now, keeping what arrived. */
  stop(): void {
    this.controller?.abort();
  }

  canRetry(): boolean {
    const { messages, status } = this.snapshot;
    const reply = messages.at(-1);
    const question = messages.at(-2);
    return (
      status !== "streaming" &&
      reply?.role === "assistant" &&
      (reply.state === "failed" || reply.state === "stopped") &&
      question?.role === "user" &&
      reply.replyTo === question.id
    );
  }

  retry(): Promise<void> {
    if (!this.canRetry()) return Promise.resolve();
    this.set({ messages: this.snapshot.messages.slice(0, -1) });
    return this.reply();
  }

  /** Removes a message, as its swipe or context action does. A reply streaming now is stopped first. */
  remove(id: string): void {
    const message = this.snapshot.messages.find((entry) => entry.id === id);
    if (message?.state === "streaming") this.stop();
    this.set({ messages: this.snapshot.messages.filter((entry) => entry.id !== id) });
  }

  /** Stops streaming for good, as the screen does when it unmounts. */
  dispose(): void {
    this.stop();
    this.listeners.clear();
  }

  private async reply(): Promise<void> {
    const history: ProviderMessage[] = this.snapshot.messages
      .filter((message) => message.state === "done" || message.state === "stopped")
      .map(({ role, text, attachments }) => ({ role, content: text, attachments }));
    const id = newId("assistant");
    const controller = new AbortController();
    this.controller = controller;
    this.set({
      status: "streaming",
      messages: [
        ...this.snapshot.messages,
        {
          id,
          replyTo: this.snapshot.messages.at(-1)!.id,
          role: "assistant",
          text: "",
          attachments: [],
          state: "streaming",
        },
      ],
    });
    try {
      const source = this.provider({ messages: history, signal: controller.signal });
      const { text, outcome } = await readReply(source, {
        signal: controller.signal,
        onText: (text) => this.patch(id, { text }),
      });
      this.patch(id, { text, state: outcome });
      this.set({ status: "idle" });
    } catch (error) {
      if (controller.signal.aborted) {
        this.patch(id, { state: "stopped" });
        this.set({ status: "idle" });
      } else {
        this.patch(id, { state: "failed", error: error instanceof Error ? error.message : String(error) });
        this.set({ status: "error" });
      }
    } finally {
      if (this.controller === controller) this.controller = undefined;
    }
  }
}
