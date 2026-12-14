import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { useKeyboardInset, useSafeAreaInsets } from "nitro-ui-renderer";
import { AIMessage, type ChatMessage, type MessageOptions } from "./ai-message";
import { Copy } from "./ai-common";
import { MessageScroller } from "./ai-message-scroller";
import { PromptInput, type DraftFiles } from "./ai-prompt-input";
import { ChatSession, type ChatProvider } from "./ai-session";
import { Suggestions } from "./ai-suggestion";
import { Stack } from "./layout";
import { useColors } from "./theme";

export type { ChatMessage, MessagePart } from "./ai-message";
export type { ChatProvider, ChatRequest } from "./ai-session";

export interface ChatProps extends MessageOptions {
  provider: ChatProvider;
  initialMessages?: readonly ChatMessage[];
  attachments?: DraftFiles;
  suggestions?: readonly string[];
  keyboard?: "self" | "route";
}

const messageId = (message: ChatMessage) => message.id;

/** Mount once per conversation. Use the conversation ID as React key when switching. */
export function Chat({
  provider,
  initialMessages,
  attachments,
  suggestions,
  keyboard = "self",
  onDecision,
  markdown,
  onOpen,
  actions,
}: ChatProps) {
  const colors = useColors();
  const inset = useKeyboardInset();
  const safe = useSafeAreaInsets();
  const [draft, setDraft] = useState("");
  const [session] = useState(() => new ChatSession(initialMessages));
  const { messages, busy, retryable } = useSyncExternalStore(session.subscribe, session.snapshot);
  useLayoutEffect(() => session.stop, [session]);

  const renderMessage = useCallback(
    (message: ChatMessage) => (
      <AIMessage
        key={message.id}
        markdown={markdown}
        onOpen={onOpen}
        actions={actions}
        message={message}
        onDecision={onDecision ? (id, approved) => session.decide(message.id, id, approved, onDecision) : undefined}
      />
    ),
    [session, markdown, onOpen, actions, onDecision],
  );

  function send() {
    const files = attachments?.files ?? [];
    if (!session.send(provider, draft, files)) return;
    setDraft("");
    if (files.length) attachments?.sent(files.map((file) => file.id));
  }

  return (
    <Stack
      layout={{
        flex: 1,
        paddingHorizontal: 12,
        paddingBottom: keyboard === "route" && inset > 0 ? 0 : safe.bottom + inset,
      }}
      style={{ background: colors.background }}
    >
      {messages.length ? (
        <MessageScroller messages={messages} getId={messageId} renderMessage={renderMessage} />
      ) : (
        <Stack layout={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <Copy muted>Start a conversation</Copy>
        </Stack>
      )}
      {!draft && !busy && suggestions && <Suggestions prompts={suggestions} onSelect={setDraft} />}
      <PromptInput
        value={draft}
        onChange={setDraft}
        attachments={attachments}
        onSend={send}
        onStop={busy ? session.stop : undefined}
        onRetry={retryable ? () => session.retry(provider) : undefined}
      />
    </Stack>
  );
}
