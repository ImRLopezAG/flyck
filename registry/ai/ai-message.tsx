import type { ReactNode } from "react";
import { Message } from "./ai-message-shell";
import { Attachment, type AttachmentFile } from "./ai-attachment";
import { Confirmation, type ProposedCall } from "./ai-confirmation";
import { Copy, Disclosure, MarkdownView, type MarkdownRenderer } from "./ai-common";
import { Sources, type Source } from "./ai-sources";
import { Tool, type ToolData } from "./ai-tool";
import { Stack } from "./layout";

export type MessagePart =
  | { type: "text"; text: string }
  | { type: "attachment"; file: AttachmentFile }
  | { type: "sources"; sources: Source[] }
  | { type: "tool"; tool: ToolData }
  | { type: "confirmation"; call: ProposedCall }
  | { type: "public-summary"; summary: string };

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  parts: MessagePart[];
  status?: "streaming" | "stopped" | "failed" | "done";
}

export interface MessageOptions {
  markdown?: MarkdownRenderer;
  onOpen?: (url: string) => void;
  onDecision?: (id: string, approved: boolean) => void;
  actions?: (message: ChatMessage) => ReactNode;
}

export function AIMessage({
  message,
  markdown,
  onOpen,
  onDecision,
  actions,
}: MessageOptions & { message: ChatMessage }) {
  const streaming = message.status === "streaming";
  return (
    <Message outgoing={message.role === "user"} sender={message.role === "user" ? "You" : "Assistant"}>
      <Stack>
        {message.parts.map((part, index) => {
          // Parts are append-only. No generated props or handlers are spread onto views.
          switch (part.type) {
            case "text":
              return (
                <MarkdownView
                  key={index}
                  renderer={markdown}
                  streaming={streaming && index === message.parts.length - 1}
                >
                  {part.text}
                </MarkdownView>
              );
            case "attachment":
              return <Attachment key={index} file={part.file} />;
            case "sources":
              return <Sources key={index} sources={part.sources} onOpen={onOpen} />;
            case "tool":
              return <Tool key={index} tool={part.tool} />;
            case "public-summary":
              return (
                <Disclosure key={index} title="Summary">
                  <Copy>{part.summary}</Copy>
                </Disclosure>
              );
            case "confirmation":
              return streaming && onDecision && message.role === "assistant" ? (
                <Confirmation key={index} call={part.call} onDecision={onDecision} />
              ) : (
                <Copy key={index} muted>
                  {part.call.name} · {part.call.decision ?? "inactive"}
                </Copy>
              );
            default:
              return null;
          }
        })}
        {streaming && <Copy muted>Writing…</Copy>}
        {message.status === "failed" && <Copy muted>Reply failed</Copy>}
        {message.status === "stopped" && <Copy muted>Stopped</Copy>}
        {actions?.(message)}
      </Stack>
    </Message>
  );
}
