import { canSubmit } from "./ai-submit";
import type { AttachmentFile } from "./ai-attachment";
import type { ChatMessage, MessagePart } from "./ai-message";

export interface ChatRequest {
  messages: readonly ChatMessage[];
  signal: AbortSignal;
  text: (delta: string) => void;
  part: (part: MessagePart) => void;
}
export type ChatProvider = (request: ChatRequest) => Promise<void>;

function readyFile({ id, name, mediaType, sizeBytes }: AttachmentFile): AttachmentFile {
  return {
    id,
    name,
    status: "ready",
    mediaType: typeof mediaType === "string" ? mediaType : undefined,
    sizeBytes: typeof sizeBytes === "number" ? sizeBytes : undefined,
  };
}

// Project protocol data before retaining it or sending history back to a provider.
// Unknown kinds (including raw reasoning), extra fields and claimed approvals stay out.
function publicPart(part: MessagePart): MessagePart | undefined {
  switch (part?.type) {
    case "text":
      if (typeof part.text === "string") return { type: "text", text: part.text };
      break;
    case "public-summary":
      if (typeof part.summary === "string") return { type: "public-summary", summary: part.summary };
      break;
    case "attachment": {
      if (typeof part.file?.id === "string" && typeof part.file.name === "string")
        return { type: "attachment", file: readyFile(part.file) };
      break;
    }
    case "sources":
      if (Array.isArray(part.sources))
        return {
          type: "sources",
          sources: part.sources
            .filter((s) => typeof s?.id === "string" && typeof s.url === "string" && typeof s.title === "string")
            .map(({ id, url, title, excerpt }) => ({
              id,
              url,
              title,
              excerpt: typeof excerpt === "string" ? excerpt : undefined,
            })),
        };
      break;
    case "tool": {
      if (!part.tool) break;
      const { name, status, input, output } = part.tool;
      if (typeof name === "string" && ["partial", "running", "result", "failed", "cancelled"].includes(status))
        return {
          type: "tool",
          tool: {
            name,
            status,
            input: typeof input === "string" ? input : undefined,
            output: typeof output === "string" ? output : undefined,
          },
        };
      break;
    }
    case "confirmation": {
      if (!part.call) break;
      const { id, name, parameters } = part.call;
      if (typeof id === "string" && typeof name === "string" && typeof parameters === "string")
        return { type: "confirmation", call: { id, name, parameters } };
    }
  }
}

type Snapshot = { messages: ChatMessage[]; busy: boolean; retryable: boolean };

export class ChatSession {
  private current?: AbortController;
  private readonly restored: Set<string>;
  private serial = 0;
  private state: Snapshot;
  private listeners = new Set<() => void>();

  constructor(initial: readonly ChatMessage[] = []) {
    this.restored = new Set(initial.map((row) => row.id));
    this.state = {
      messages: initial.map((message) =>
        message.status === "streaming" ? { ...message, status: "stopped" } : message,
      ),
      busy: false,
      retryable: false,
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.state;

  private publish(messages: ChatMessage[], retryable = false) {
    this.state = { messages, busy: !!this.current, retryable };
    for (const listener of this.listeners) listener();
  }

  private id() {
    let id: string;
    do {
      id = "turn-" + ++this.serial;
    } while (this.restored.has(id));
    return id;
  }

  send(provider: ChatProvider, text: string, files: readonly AttachmentFile[]) {
    if (this.current || !canSubmit(text, files)) return false;
    const parts: MessagePart[] = files.map((file) => ({ type: "attachment", file: readyFile(file) }));
    if (text.trim()) parts.push({ type: "text", text });
    void this.reply(provider, [...this.state.messages, { id: this.id(), role: "user", parts }]);
    return true;
  }

  retry(provider: ChatProvider) {
    if (this.state.retryable) void this.reply(provider, this.state.messages.slice(0, -1));
  }

  stop = () => {
    const active = this.current;
    if (!active) return;
    this.finish("stopped");
    active.abort();
  };

  private update(change: Partial<ChatMessage>, retryable = false) {
    const messages = this.state.messages.slice();
    const index = messages.length - 1;
    messages[index] = { ...messages[index]!, ...change };
    this.publish(messages, retryable);
  }

  private finish(status: "done" | "stopped" | "failed") {
    this.current = undefined;
    this.update({ status }, status !== "done");
  }

  decide(replyId: string, id: string, approved: boolean, submit: (id: string, approved: boolean) => void) {
    const reply = this.state.messages.at(-1);
    if (!this.current || reply?.id !== replyId) return;
    const parts = reply.parts.slice();
    const index = parts.findIndex((part) => part.type === "confirmation" && part.call.id === id);
    const part = parts[index];
    if (part?.type !== "confirmation" || part.call.decision) return;
    parts[index] = { type: "confirmation", call: { ...part.call, decision: approved ? "approved" : "denied" } };
    this.update({ parts });
    submit(id, approved);
  }

  private async reply(provider: ChatProvider, history: ChatMessage[]) {
    const controller = new AbortController();
    this.current = controller;
    this.publish([...history, { id: this.id(), role: "assistant", status: "streaming", parts: [] }]);
    const append = (incoming: MessagePart) => {
      if (this.current !== controller) return;
      const part = publicPart(incoming);
      if (!part) return;
      const parts = this.state.messages.at(-1)!.parts.slice();
      if (part.type === "confirmation" && parts.some((p) => p.type === "confirmation" && p.call.id === part.call.id))
        return;
      const last = parts.at(-1);
      if (part.type === "text" && last?.type === "text") {
        parts[parts.length - 1] = { type: "text", text: last.text + part.text };
      } else parts.push(part);
      this.update({ parts });
    };
    try {
      await provider({
        messages: history.filter((row) => row.status !== "failed" && row.status !== "stopped"),
        signal: controller.signal,
        text: (delta) => append({ type: "text", text: delta }),
        part: append,
      });
      if (this.current === controller) this.finish("done");
    } catch {
      if (this.current === controller) this.finish("failed");
    }
  }
}
