// The conversation screen both variants share: behaviour, native controls and accessibility here,
// looks in a `ChatSkin` written once with Tailwind classes and once with StyleX.

import { AccessibleView, useTheme } from "flyck";
import { clipboard, imagePicker } from "flyck/device";
import { feedback } from "../native/Feedback";
import { useAccessibility } from "flyck/kit";
import {
  useAdaptiveLayout,
  ContextMenu,
  Icon,
  List,
  SwipeActions,
  TextField,
  toast,
  type ListRef,
  type PlatformIcon,
} from "@flyck/ui";
import { TapGestureRecognizer, View, useKeyboardInset, useSafeAreaInsets } from "nitro-ui-renderer";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { attachmentLabel, toAttachment } from "./attachments";
import { blocksText, parseMarkdown, type MarkdownBlock, type MarkdownRun } from "./markdown";
import { CodeText, Thumbnail, RichText } from "./native";
import { ChatSession, MAX_ATTACHMENTS, type ChatMessage } from "./session";
import { demoProvider, type ChatProvider, type ProviderAttachment } from "./stream";

/** The look of each part of the screen. Each variant fills it with static classes or StyleX. */
export interface ChatSkin {
  Screen: ComponentType<{ children: ReactNode }>;
  Empty: ComponentType<{ title: string; body: string }>;
  Bubble: ComponentType<{ role: ChatMessage["role"]; children: ReactNode }>;
  Status: ComponentType<{ tone: "muted" | "error"; children: string }>;
  CodeFrame: ComponentType<{ language: string; children: ReactNode; actions: ReactNode }>;
  Quote: ComponentType<{ children: ReactNode }>;
  Rule: ComponentType;
  Thumb: ComponentType<{ children: ReactNode }>;
  Composer: ComponentType<{ children: ReactNode }>;
  Field: ComponentType<{ children: ReactNode }>;
}

/** Colours the native RichText takes as numbers, per scheme. Contrast is at least 4.5:1 on its bubble. */
export interface TextPalette {
  text: number;
  link: number;
  codeChip: number;
  userText: number;
  userLink: number;
  userCodeChip: number;
  codeText: number;
  icon: number;
  accent: number;
  onAccent: number;
  danger: number;
}

const LIGHT: TextPalette = {
  text: 0x111114ff,
  link: 0x0f766eff,
  codeChip: 0xe7eaeeff,
  userText: 0xffffffff,
  userLink: 0xffffffff,
  userCodeChip: 0xffffff33,
  codeText: 0x1f2328ff,
  icon: 0x3c3c43ff,
  accent: 0x0f766eff,
  onAccent: 0xffffffff,
  danger: 0xc62828ff,
};

const DARK: TextPalette = {
  text: 0xf2f2f7ff,
  link: 0x5eead4ff,
  codeChip: 0x2c2f36ff,
  userText: 0xffffffff,
  userLink: 0xccfbf1ff,
  userCodeChip: 0xffffff26,
  codeText: 0xe6edf3ff,
  icon: 0xd1d1d6ff,
  accent: 0x2dd4bfff,
  onAccent: 0x042f2eff,
  danger: 0xff8a80ff,
};

export const paletteFor = (scheme: string): TextPalette => (scheme === "dark" ? DARK : LIGHT);

/** Words on screen and read by VoiceOver and TalkBack. Pass translated ones through `labels`. */
export interface ChatLabels {
  emptyTitle: string;
  emptyBody: string;
  placeholder: string;
  send: string;
  stop: string;
  attach: string;
  retry: string;
  copy: string;
  copied: string;
  delete: string;
  removeAttachment: string;
  you: string;
  assistant: string;
  writing: string;
  stopped: string;
  failed: string;
  tooMany: string;
  pickFailed: string;
}

export const DEFAULT_LABELS: ChatLabels = {
  emptyTitle: "Start a conversation",
  emptyBody: "Ask anything, or attach a photo. Replies stream in as they are written.",
  placeholder: "Message",
  send: "Send",
  stop: "Stop reply",
  attach: "Attach photos or videos",
  retry: "Retry",
  copy: "Copy",
  copied: "Copied",
  delete: "Delete",
  removeAttachment: "Remove attachment",
  you: "You",
  assistant: "Assistant",
  writing: "Writing…",
  stopped: "Stopped",
  failed: "Reply failed",
  tooMany: `A message carries up to ${MAX_ATTACHMENTS} files`,
  pickFailed: "Could not open your photos",
};

/** Props for `TailwindChat` and `StyleXChat`. All are optional. */
export interface ChatProps {
  /** Answers the conversation; a local demo that streams a sample reply by default. */
  provider?: ChatProvider;
  /** Messages shown when the screen opens. */
  initialMessages?: readonly ChatMessage[];
  labels?: Partial<ChatLabels>;
  /**
   * "self" (default) lifts the composer above the keyboard. Use "route" when the route already
   * insets for the keyboard (`keyboard: { avoid: "inset" }`), so the space is not added twice.
   */
  keyboard?: "self" | "route";
}

const GLYPHS = {
  attach: { ios: "paperclip", android: "ic_add_a_photo" },
  send: { ios: "arrow.up", android: "flyck_symbol_send" },
  stop: { ios: "stop.fill", android: "ic_close" },
  retry: { ios: "arrow.clockwise", android: "ic_repeat" },
  remove: { ios: "xmark", android: "ic_close" },
  copy: { ios: "doc.on.doc", android: "ic_check" },
} satisfies Record<string, PlatformIcon>;

const FONT = 16;
const CODE_FONT = 14;
/** The bubble's sideways padding and its widest share of the window. */
const BUBBLE_PADDING = 14;
const BUBBLE_SHARE = 0.82;
/** Apple's and Material's smallest tap target. */
const TARGET = 44;

function useTap(onTap: () => void) {
  return useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = onTap;
    return [tap];
  }, [onTap]);
}

/** A glyph in a 44-point target, read as a button with its label. */
function GlyphButton({
  glyph,
  label,
  tint,
  background,
  disabled = false,
  onPress,
}: {
  glyph: PlatformIcon;
  label: string;
  tint: number;
  background?: number;
  disabled?: boolean;
  onPress: () => void;
}) {
  const latest = useRef(onPress);
  latest.current = onPress;
  const tap = useTap(useMemo(() => () => latest.current(), []));
  return (
    <AccessibleView
      accessibilityLabel={label}
      accessibilityRole="button"
      {...(disabled ? { accessibilityHint: "Unavailable" } : { gestureRecognizers: tap })}
      layout={{ width: TARGET, height: TARGET, alignItems: "center", justifyContent: "center" }}
    >
      <View
        layout={{ width: 34, height: 34, alignItems: "center", justifyContent: "center" }}
        style={{
          ...(background === undefined ? {} : { background, cornerRadius: 17 }),
          opacity: disabled ? 0.4 : 1,
        }}
      >
        <Icon icon={glyph} size={18} color={tint} />
      </View>
    </AccessibleView>
  );
}

function Runs({
  runs,
  user,
  palette,
  width,
}: {
  runs: readonly MarkdownRun[];
  user: boolean;
  palette: TextPalette;
  width: number;
}) {
  return (
    <RichText
      runs={runs}
      fontSize={FONT}
      wrap={width}
      color={user ? palette.userText : palette.text}
      linkColor={user ? palette.userLink : palette.link}
      codeBackground={user ? palette.userCodeChip : palette.codeChip}
    />
  );
}

function Block({
  block,
  skin,
  user,
  palette,
  width,
  labels,
}: {
  block: MarkdownBlock;
  skin: ChatSkin;
  user: boolean;
  palette: TextPalette;
  width: number;
  labels: ChatLabels;
}) {
  switch (block.type) {
    case "heading":
      return (
        <RichText
          runs={block.runs.map((run) => ({ ...run, bold: true }))}
          fontSize={block.level <= 2 ? FONT + 4 : FONT + 1}
          wrap={width}
          color={user ? palette.userText : palette.text}
          linkColor={user ? palette.userLink : palette.link}
          codeBackground={user ? palette.userCodeChip : palette.codeChip}
        />
      );
    case "paragraph":
      return <Runs runs={block.runs} user={user} palette={palette} width={width} />;
    case "quote":
      return (
        <skin.Quote>
          <Runs runs={block.runs} user={user} palette={palette} width={width - 14} />
        </skin.Quote>
      );
    case "list":
      return (
        <View layout={{ gap: 4 }}>
          {block.items.map((item, index) => (
            <View key={index} layout={{ flexDirection: "row", gap: 6 }}>
              <View layout={{ width: 22, alignItems: "flex-end" }}>
                <Runs
                  runs={[{ text: item.marker, bold: false, italic: false, strike: false, code: false, link: "" }]}
                  user={user}
                  palette={palette}
                  width={22}
                />
              </View>
              <Runs runs={item.runs} user={user} palette={palette} width={width - 28} />
            </View>
          ))}
        </View>
      );
    case "rule":
      return <skin.Rule />;
    case "code": {
      const copy = () => {
        clipboard.set(block.code);
        feedback("select");
        toast.success({ title: labels.copied, position: "bottom" });
      };
      return (
        <skin.CodeFrame
          language={block.language === "" ? "code" : block.language}
          actions={
            <GlyphButton
              glyph={GLYPHS.copy}
              label={`${labels.copy} ${block.language} code`.replace(/\s+/g, " ")}
              tint={palette.icon}
              onPress={copy}
            />
          }
        >
          <CodeText code={block.code} fontSize={CODE_FONT} width={width} color={palette.codeText} />
        </skin.CodeFrame>
      );
    }
  }
}

function Attachments({
  files,
  skin,
  palette,
  labels,
  onRemove,
}: {
  files: readonly ProviderAttachment[];
  skin: ChatSkin;
  palette: TextPalette;
  labels: ChatLabels;
  onRemove?: (uri: string) => void;
}) {
  if (files.length === 0) return null;
  return (
    <View layout={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {files.map((file) => (
        <View key={file.uri} layout={{ position: "relative" }}>
          <AccessibleView accessibilityLabel={attachmentLabel(file)}>
            <skin.Thumb>
              {file.kind === "image" ? (
                <Thumbnail uri={file.uri} />
              ) : (
                <View layout={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}>
                  <Icon icon={{ ios: "play.rectangle.fill", android: "ic_videocam" }} size={26} color={palette.icon} />
                </View>
              )}
            </skin.Thumb>
          </AccessibleView>
          {onRemove === undefined ? null : (
            <View layout={{ position: "absolute", top: -14, right: -14 }}>
              <GlyphButton
                glyph={GLYPHS.remove}
                label={`${labels.removeAttachment}, ${file.name}`}
                tint={palette.onAccent}
                background={palette.accent}
                onPress={() => onRemove(file.uri)}
              />
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

function MessageRow({
  message,
  width,
  isLast,
  session,
  skin,
  palette,
  labels,
}: {
  message: ChatMessage;
  width: number;
  isLast: boolean;
  session: ChatSession;
  skin: ChatSkin;
  palette: TextPalette;
  labels: ChatLabels;
}) {
  const user = message.role === "user";

  const blocks = useMemo(
    () =>
      user
        ? [
            {
              type: "paragraph",
              runs: [{ text: message.text, bold: false, italic: false, strike: false, code: false, link: "" }],
            } satisfies MarkdownBlock,
          ]
        : parseMarkdown(message.text),
    [user, message.text],
  );
  const text = user ? message.text : blocksText(blocks);
  const canRetry = isLast && !user && (message.state === "failed" || message.state === "stopped");
  const copy = () => {
    clipboard.set(text);
    toast.success({ title: labels.copied, position: "bottom" });
  };
  // Every swipe action is also in the long-press menu, and SwipeActions gives VoiceOver and
  // TalkBack the same actions, so no action needs the gesture.
  const swipe = [
    ...(text === "" ? [] : [{ title: labels.copy, icon: GLYPHS.copy, onPress: copy }]),
    ...(canRetry ? [{ title: labels.retry, icon: GLYPHS.retry, onPress: () => void session.retry() }] : []),
  ];
  const remove = {
    title: labels.delete,
    icon: { ios: "trash", android: "ic_close" },
    destructive: true,
    onPress: () => session.remove(message.id),
  };
  const status =
    message.state === "streaming"
      ? labels.writing
      : message.state === "stopped"
        ? labels.stopped
        : message.state === "failed"
          ? `${labels.failed}${message.error === undefined ? "" : `: ${message.error}`}`
          : undefined;
  return (
    <SwipeActions leading={swipe} trailing={[remove]} layout={{ paddingHorizontal: 12, paddingVertical: 4 }}>
      <View layout={{ alignItems: user ? "flex-end" : "flex-start", gap: 4 }}>
        <ContextMenu items={[...swipe, remove]}>
          <skin.Bubble role={message.role}>
            <Attachments files={message.attachments} skin={skin} palette={palette} labels={labels} />
            {blocks.map((block, index) => (
              <Block
                key={index}
                block={block}
                skin={skin}
                user={user}
                palette={palette}
                width={width}
                labels={labels}
              />
            ))}
          </skin.Bubble>
        </ContextMenu>
        {status === undefined ? null : (
          <View layout={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <skin.Status tone={message.state === "failed" ? "error" : "muted"}>{status}</skin.Status>
            {canRetry ? (
              <GlyphButton
                glyph={GLYPHS.retry}
                label={labels.retry}
                tint={palette.accent}
                onPress={() => void session.retry()}
              />
            ) : null}
          </View>
        )}
      </View>
    </SwipeActions>
  );
}

/** The conversation screen, drawn with `skin`. */
export function ChatView({
  skin,
  provider,
  initialMessages,
  labels: overrides,
  keyboard = "self",
}: ChatProps & { skin: ChatSkin }) {
  const labels = useMemo(() => ({ ...DEFAULT_LABELS, ...overrides }), [overrides]);
  const palette = paletteFor(useTheme().colorScheme);
  const fallback = useMemo(() => demoProvider(), []);
  const [session] = useState(() => new ChatSession(provider ?? fallback, initialMessages));
  useEffect(() => session.setProvider(provider ?? fallback), [session, provider, fallback]);
  useEffect(() => () => session.dispose(), [session]);
  const { messages, status, draftAttachments } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [draft, setDraft] = useState("");
  const list = useRef<ListRef<ChatMessage>>(null);
  const insets = useSafeAreaInsets();
  const keyboardInset = useKeyboardInset();
  const { reduceMotion } = useAccessibility();
  const { width } = useAdaptiveLayout();
  const bubbleWidth = Math.max(48, Math.floor((width - 24) * BUBBLE_SHARE) - BUBBLE_PADDING * 2 - 2);
  const rowState = useMemo(
    () => ({ labels, palette, bubbleWidth, count: messages.length }),
    [labels, palette, bubbleWidth, messages.length],
  );
  const streaming = status === "streaming";

  const send = () => {
    if (!session.canSend(draft)) return;
    feedback("select");
    void session.send(draft);
    setDraft("");
    requestAnimationFrame(() => list.current?.scrollToEnd({ animated: !reduceMotion }));
  };
  const stop = () => {
    feedback("select");
    session.stop();
  };
  const pick = async () => {
    const room = MAX_ATTACHMENTS - session.getSnapshot().draftAttachments.length;
    if (room <= 0) {
      toast.error({ title: labels.tooMany });
      return;
    }
    try {
      const picked = await imagePicker.pick({ media: "all", limit: room, quality: 0.8 });
      const left = session.attach(picked.map(toAttachment));
      if (left > 0) toast.error({ title: labels.tooMany });
    } catch (error) {
      toast.error({ title: labels.pickFailed, ...(error instanceof Error ? { description: error.message } : {}) });
    }
  };

  // Above the keyboard when it is up, above the home indicator when it is not.
  const lift = keyboardInset > 0 ? (keyboard === "self" ? keyboardInset : 0) : insets.bottom;
  const canSend = session.canSend(draft);
  return (
    <skin.Screen>
      {messages.length === 0 ? (
        <View layout={{ flex: 1, justifyContent: "center", paddingHorizontal: 32 }}>
          <skin.Empty title={labels.emptyTitle} body={labels.emptyBody} />
        </View>
      ) : (
        <List
          ref={list}
          data={messages}
          keyExtractor={(message) => message.id}
          extraData={rowState}
          renderItem={({ item, index }) => (
            <MessageRow
              message={item}
              width={bubbleWidth}
              isLast={index === messages.length - 1}
              session={session}
              skin={skin}
              palette={palette}
              labels={labels}
            />
          )}
          initialScrollAtEnd
          maintainScrollAtEnd={{ animated: !reduceMotion }}
          contentContainerStyle={{ paddingVertical: 12 }}
          layout={{ flex: 1 }}
        />
      )}
      <skin.Composer>
        <View layout={{ paddingBottom: lift, gap: 8 }}>
          <Attachments
            files={draftAttachments}
            skin={skin}
            palette={palette}
            labels={labels}
            onRemove={(uri) => session.detach(uri)}
          />
          <View layout={{ flexDirection: "row", alignItems: "flex-end", gap: 4 }}>
            <GlyphButton
              glyph={GLYPHS.attach}
              label={labels.attach}
              tint={palette.icon}
              disabled={draftAttachments.length >= MAX_ATTACHMENTS}
              onPress={() => void pick()}
            />
            <skin.Field>
              <TextField
                value={draft}
                label={labels.placeholder}
                placeholder={labels.placeholder}
                multiline={{ maxLines: 6 }}
                borderless
                returnKeyType="send"
                autoCapitalize="sentences"
                onChangeText={setDraft}
                onSubmit={send}
                layout={{ flex: 1 }}
              />
            </skin.Field>
            {streaming ? (
              <GlyphButton
                glyph={GLYPHS.stop}
                label={labels.stop}
                tint={palette.onAccent}
                background={palette.danger}
                onPress={stop}
              />
            ) : (
              <GlyphButton
                glyph={GLYPHS.send}
                label={labels.send}
                tint={palette.onAccent}
                background={palette.accent}
                disabled={!canSend}
                onPress={send}
              />
            )}
          </View>
        </View>
      </skin.Composer>
    </skin.Screen>
  );
}
