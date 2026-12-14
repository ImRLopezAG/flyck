// A streaming chat screen in two editable variants with the same behaviour: `TailwindChat` and
// `StyleXChat`. Neither needs props; pass `provider` to answer with a real model.

export { TailwindChat } from "./tailwind";
export { StyleXChat } from "./stylex";
export {
  DEFAULT_LABELS,
  paletteFor,
  type ChatLabels,
  type ChatProps,
  type ChatSkin,
  type TextPalette,
} from "./chat-view";
export { ChatSession, MAX_ATTACHMENTS, type ChatMessage, type ChatSnapshot, type ChatStatus } from "./session";
export {
  demoProvider,
  readReply,
  type ChatChunk,
  type ChatProvider,
  type ChatRequest,
  type ProviderAttachment,
  type ProviderMessage,
} from "./stream";
export { blocksText, parseInline, parseMarkdown, type MarkdownBlock, type MarkdownRun } from "./markdown";
