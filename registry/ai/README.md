# Native AI Elements and chat

Choose one engine from the [registry setup](../README.md). Use an aligned Flyck host exporting `flyck/motion`. Install the list module with `bunx flyck add list` before using Chat, Message Scroller, Trace, File Tree, Queue, Terminal, Test Results or surfaces embedding those lists. Adding a new native module requires an updated host. There are no AI SDK, Markdown or web dependencies.

Set `ref` to the full GitHub commit SHA containing these items. Run one command in a starter.

```sh
npx --yes shadcn@4.24.1 add "ImRLopezAG/flyck/ai-chat-tailwind#$ref"
npx --yes shadcn@4.24.1 add "ImRLopezAG/flyck/ai-chat-stylex#$ref"
```

Every stem below takes either suffix. Items include their local source imports at the same revision. They share editable files in `src/components/ui`. Mixing suffixes overwrites the shared layout. Use ThemeProvider with Neutral (default), Zinc, Gray, Slate or Stone in lowercase. Mode follows the system unless set to light or dark. Disclosures and step changes use Flyck motion with reduced-motion support. Native buttons, fields, sheets and lists provide interaction.

## Run a conversation

This local provider exercises streaming with no keys or network. Replace it with an adapter to your service. Keep provider credentials on the server.

```tsx
import { Chat, type ChatProvider } from "@/components/ui/ai-chat";
import { ThemeProvider } from "@/components/ui/theme";

const demo: ChatProvider = async ({ messages, signal, text, part }) => {
  for (const word of ["Received ", String(messages.length), " messages."]) {
    await new Promise<void>((resolve) => setTimeout(resolve, 150));
    if (signal.aborted) return;
    text(word);
  }
  part({ type: "public-summary", summary: "Counted visible messages." });
};

export function Conversation() {
  return (
    <ThemeProvider palette="zinc">
      <Chat provider={demo} suggestions={["Hello", "What can you do?"]} />
    </ThemeProvider>
  );
}
```

Mount in a flex route. Change the React key per conversation. Supply immutable, validated initialMessages with unique IDs on mount. History and draft live in memory. Pass keyboard="route" if the route already handles the keyboard inset. Return inserts a newline. Send is explicit. Suggestions fill the draft. Use actions(message) for trusted app controls.

The adapter receives messages, signal, text(delta) and part(value). Resolve when finished, reject on failure, and connect the signal to transport cancellation. Emit append-only parts. Stop and unmount abort the active request. Late events are ignored. Retry replaces the last stopped or failed response and preserves the next draft. Requests omit failed and stopped assistant turns. Batch high-frequency deltas and enforce response size and time limits in the adapter.

### Files

Pass an attachments object with controlled files, pick(), remove(id), sent(ids), optional retry(id) and optional preview(file). Each file carries id, name, status (uploading, failed or ready), optional progress from zero to one, mediaType and sizeBytes. Pick and upload in the app. Cancel uploads on removal and release resources on unmount. Use stable upload IDs your backend can resolve on retry. Clear only the IDs passed to sent when a message is accepted locally. Pending or failed files block sending. Supply thumbnails from trusted local state. Messages never automatically fetch attachments.

### Markdown and trust

The fallback shows literal native text, including incomplete Markdown. Once the optional sibling package is available in your app, inject its named export.

```tsx
import { Markdown } from "@flyck/markdown";

<Chat provider={demo} markdown={Markdown} />;
```

AIMessage accepts the same markdown prop. Reasoning calls it renderer. Both supply children as a string and streaming as an optional boolean. Use a renderer that treats generated text as untrusted, disables active HTML and remote media and validates links. Never evaluate code or run terminal output. Only forward public, scrubbed content. Do not pass internal model reasoning, credentials, raw logs or arbitrary provider payloads. Validate restored history separately.

Sources group HTTPS URLs and show their destinations. The app receives onOpen(url) only after user action. Enforce the app's host policy there. For tools, emit display-only tool parts. To request approval, emit a confirmation part with a unique call ID, name and complete human-readable parameters. Keep the request open for the decision. Bind onDecision(id, approved) to your service and handle delivery failure there. Dismissal has no effect. The backend must authenticate the user, bind each single-use ID to the exact immutable parameters and active conversation, and expire it on cancellation. Never interpret a message or local decision as authorization on the server.

## Catalog

| Item stem                         | Editable surface                                                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| ai-chat                           | Chat combines the stream session, list, suggestions and prompt.                                                                             |
| ai-message                        | AIMessage wraps Message with text, attachment, sources, tool, confirmation and public-summary parts.                                        |
| ai-prompt-input                   | PromptInput controls multiline text, files and send, stop or retry.                                                                         |
| ai-suggestion                     | Suggestion and Suggestions call onSelect with the chosen prompt.                                                                            |
| ai-confirmation                   | Confirmation reviews a ProposedCall in a sheet. Limits are 256 characters for ID, 128 for name and 8192 for parameters.                     |
| ai-tool                           | Tool displays partial input, running, result, failed or cancelled state.                                                                    |
| ai-inline-citation, ai-sources    | InlineCitation places numbered controls beside text runs. Sources lists grouped source cards.                                               |
| ai-chain-of-thought, ai-reasoning | ChainOfThought accepts publicSummary and publicSteps. Reasoning expands a publicSummary.                                                    |
| ai-checkpoint, ai-plan            | Checkpoint confirms restoration by ID. Plan passes version and section ID to edit handlers. Increment version on every edit.                |
| ai-context, ai-model-selector     | Context shows token usage or unknown limits. ModelSelector searches by provider and model.                                                  |
| ai-file-tree                      | FileTree expands folders and preserves selection by ID.                                                                                     |
| ai-queue, ai-task                 | Queue delegates moves, cancellation and retry. Task separates local completion from remote progress.                                        |
| ai-stack-trace, ai-terminal       | StackTrace uses only trusted publicLabels and numeric positions. Terminal strips escapes and caps history at 2000 lines of 4096 characters. |
| ai-subagent, ai-test-results      | Subagent groups events by actor. TestResults filters suites and expands one diagnostic.                                                     |

The eight ordinary controls also use ai-prefixed install IDs. The two Message entries share a single ordinary shell.

| Item stem                      | Editable surface                                                                                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ai-message-shell, ai-bubble    | Message composes avatar, sender, metadata and action slots around Bubble. Control grouping, collapse and reactions by ID.                                      |
| ai-attachment                  | Attachment displays metadata and optional preview, retry and cancellation.                                                                                     |
| ai-code-block                  | CodeBlock wraps long lines. Supply onCopy for original or selected line ranges and highlight for closed fences. Nitro Text lacks selectable spans.             |
| ai-marker, ai-message-scroller | Marker labels system, unread or ordinary events. MessageScroller uses stable IDs, native prepend anchoring, follow at bottom, firstUnreadId and onLoadEarlier. |
| ai-questionnaire               | Questionnaire collects required, optional, single, multiple and freeform answers. Key by questionnaire ID.                                                     |
| ai-trace                       | Trace expands public events with stable IDs, summaries, status and optional durationMs.                                                                        |

## Verification

Run from the repository root.

```sh
bunx tsc -p registry
node --test registry/tests/ai/catalog.test.mjs registry/tests/registry.test.mjs
bun test --isolate registry/tests/ai/*.test.jsx
bunx shadcn@4.24.1 registry validate
# Published HEAD only
node registry/tests/github.mjs
```

Host doubles verify state and native props. On main, check keyboard and IME composition, large type, VoiceOver and TalkBack, reduced motion, dark and light contrast, sheet dismissal, native recycling, prepends and growing replies on both platforms. No device or pixel parity claim is made.
