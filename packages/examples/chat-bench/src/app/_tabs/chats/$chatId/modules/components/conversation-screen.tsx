import { stylex } from "@flyck/style";
import { Platform } from "nitro-ui-core";
import { useFlag } from "@flyck/flags";
import { usePreferences } from "../../../../../../lib/preferences";
import { useLocale, useT } from "@flyck/i18n";
import type { DayWords } from "../../../modules/helpers/format";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AccessibleView, Link, useTheme } from "flyck";
import { ActionSheet, Icon, List, toast, type DialogAction, type PlatformIcon } from "@flyck/ui";
import { share } from "@flyck/share";
import { clipboard, haptics } from "flyck/device";
import {
  Image,
  Keyboard,
  TapGestureRecognizer,
  TextInput,
  View,
  useKeyboardInset,
  useSafeAreaInsets,
  type TextInputRef,
  type ViewRef,
} from "nitro-ui-renderer";
import { Avatar, Secondary, Title } from "../../../../../../components/ui";
import type { Avatar as AvatarImage } from "../../../../../../lib/directory";
import { wallpaper } from "../../../../../../lib/assets";
import { composerAction, composerHeight, composerTextWidth, type ComposerAction } from "../helpers/composer";
import { LIST_PADDING, type ChatController } from "../../../modules/helpers/controller";
import { retrySent, send, sendVoiceNote, textMetrics } from "../../../modules/helpers/conversation";
import { useHoldToRecord, useVoiceRecorder, type VoiceRecording } from "@flyck/device/audio";
import { VoiceLockHint, VoiceRecorderBar, type VoiceColors, type VoiceLabels } from "@flyck/device/audio/ui";
import { metaRoom } from "../../../modules/helpers/format";
import { sharePhoto } from "../helpers/share-photo";
import { useOpenCamera } from "../../../../../modules/hooks/open-camera";
import { chatRenderers } from "./rows";
import { paletteFor, type ChatPalette } from "../helpers/theme";

function useTap(onTap: () => void) {
  return useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = onTap;
    return [tap];
  }, [onTap]);
}

/** The conversation's palette, following the app's light or dark scheme. */
export function useChatPalette(): ChatPalette {
  return paletteFor(useTheme().colorScheme);
}

/** Who the conversation is with, as its header shows them. */
export interface ConversationPeer {
  id: string;
  title: string;
  subtitle: string;
  avatar: AvatarImage;
  /** Draws the status ring around the avatar. */
  hasStatus: boolean;
}

/**
 * The navigation bar's title view: the avatar, with its status ring, and the name over the
 * status line. Tapping it opens contact info.
 */
export function ConversationTitle({ peer }: { peer: ConversationPeer }) {
  return (
    <Link
      to="/contact/$chatId"
      params={{ chatId: peer.id }}
      layout={{ flexDirection: "row", alignItems: "center", gap: 8, maxWidth: 240 }}
    >
      <Avatar image={peer.avatar} size={34} ring={peer.hasStatus} />
      <View layout={{ flexShrink: 1 }}>
        <Title size={16}>{peer.title}</Title>
        <Secondary size={12}>{peer.subtitle}</Secondary>
      </View>
    </Link>
  );
}

// The composer's pill field in StyleX, light and dark, as the chat palette's `field` colours.
const composer = stylex.create({
  field: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    borderWidth: 0.5,
    borderRadius: 18,
    backgroundColor: { default: "#ffffff", "@media (prefers-color-scheme: dark)": "#2c2c2e" },
    borderColor: { default: "#d1d1d6", "@media (prefers-color-scheme: dark)": "#3a3a3c" },
  },
});

const INPUT_FONT = 17;
const INPUT = { min: 36, max: 120, padding: 16 } as const;
const ROUND = 38;

const GLYPHS = {
  plus: { ios: "plus", android: "ic_add" },
  sticker: { ios: "face.smiling", android: "ic_sticker" },
  camera: { ios: "camera", android: "ic_camera" },
  mic: { ios: "mic.fill", android: "ic_mic" },
  send: { ios: "paperplane.fill", android: "flyck_symbol_send" },
} satisfies Record<string, PlatformIcon>;

/** A native glyph (an SF Symbol, or a Material drawable) in a 36-point target, read by its label. */
function GlyphButton({
  glyph,
  tint,
  label,
  size = 24,
  onPress,
}: {
  glyph: PlatformIcon;
  tint: number;
  label: string;
  size?: number;
  onPress?: () => void;
}) {
  const tap = useTap(useMemo(() => () => onPress?.(), [onPress]));
  // The label and button role are on the tap target, not the glyph inside it.
  return (
    <AccessibleView
      accessibilityLabel={label}
      accessibilityRole="button"
      layout={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
      {...(onPress === undefined ? {} : { gestureRecognizers: tap })}
    >
      <Icon icon={glyph} size={size} color={tint} />
    </AccessibleView>
  );
}

/** The recording bar's colours, from the conversation's palette. */
function voiceColors(palette: ChatPalette): Partial<VoiceColors> {
  return {
    text: palette.text,
    secondary: palette.secondary,
    accent: palette.accent,
    bar: palette.voicePlay,
    send: palette.accent,
    record: palette.failed,
    background: palette.bar,
  };
}

/** The recording bar's words, in the app's language. */
function useVoiceLabels(): Partial<VoiceLabels> {
  const t = useT();
  return {
    slideToCancel: t("Slide to cancel"),
    delete: t("Delete recording"),
    pause: t("Pause recording"),
    resume: t("Resume recording"),
    send: t("Send voice message"),
    lock: t("Slide up to lock"),
  };
}

/**
 * The composer: "+" for the attach sheet, the pill field with the sticker button inside it, the
 * camera, and the round accent button, a microphone that turns into send once there is text.
 * Holding the microphone records a voice message: slide toward the leading edge to cancel, up to
 * lock it hands-free, let go to send. A locked or paused recording shows the full recording bar.
 */
export function Composer({
  chatId,
  onSend,
  onVoice,
}: {
  chatId: string;
  onSend: (text: string) => void;
  onVoice: (recording: VoiceRecording) => void;
}) {
  const t = useT();
  const stickers = useFlag("stickers");
  const openCamera = useOpenCamera(chatId);
  const palette = useChatPalette();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const input = useRef<TextInputRef>(null);
  const mic = useRef<ViewRef>(null);
  const labels = useVoiceLabels();
  const { locale } = useLocale();
  const micOff = t("Could not record a voice message");
  const [action, setAction] = useState<ComposerAction>("mic");
  const recorder = useVoiceRecorder({
    onStart: () => haptics.impact("medium"),
    onSend: onVoice,
    onCancel: (reason) => {
      if (reason === "user") haptics.notify("warning");
    },
    onError: (error) =>
      toast.error({ title: micOff, ...(error instanceof Error ? { description: error.message } : {}) }),
  });
  const hold = useHoldToRecord(mic, recorder, {
    enabled: action === "mic",
    // Right-to-left languages cancel by sliding right.
    rtl: /^(ar|fa|he|ur)\b/.test(locale),
    onAction: (step) => {
      if (step.type === "lock") haptics.selection();
    },
  });
  const recording = recorder.state !== "idle";
  const paused = recorder.state === "paused" || recorder.state === "interrupted";
  // A multiline input has no intrinsic height that follows its text, so the pill is sized from
  // the measured text: one line at rest, growing to its most, then scrolling inside.
  const [inputHeight, setInputHeight] = useState<number>(INPUT.min);
  const change = (text: string) => {
    const next = composerAction(text);
    setAction(next);
    const metrics = textMetrics();
    const [measured = 0] =
      text === "" ? [0] : metrics.heights([text], INPUT_FONT, composerTextWidth(metrics.windowWidth, next));
    setInputHeight(composerHeight(measured, INPUT));
  };
  const round = useTap(
    useMemo(
      () => () => {
        const text = input.current?.text.trim() ?? "";
        if (text === "") return;
        onSend(text);
        input.current?.setText("");
        setAction("mic");
        setInputHeight(INPUT.min);
      },
      [onSend],
    ),
  );
  // The route pads the screen by the keyboard's height; the home indicator hides behind the keyboard.
  const bottom = 6 + (keyboard > 0 ? 0 : insets.bottom);
  const colors = voiceColors(palette);
  if (recording && (hold.locked || paused)) {
    return (
      <View style={{ background: palette.bar }}>
        <View layout={{ height: 0.33 }} style={{ background: palette.hairline }} />
        <VoiceRecorderBar
          recorder={recorder}
          hold={hold}
          colors={colors}
          labels={labels}
          bottomInset={keyboard > 0 ? 0 : insets.bottom}
          onDelete={() => recorder.cancel()}
          onTogglePause={() => (paused ? recorder.resume() : recorder.pause())}
          onSend={() => void recorder.send()}
        />
      </View>
    );
  }
  return (
    <View style={{ background: palette.bar }}>
      <View layout={{ height: 0.33 }} style={{ background: palette.hairline }} />
      <View
        layout={{
          flexDirection: "row",
          alignItems: "flex-end",
          paddingTop: 6,
          paddingBottom: bottom,
          paddingHorizontal: 8,
          gap: 4,
        }}
      >
        {recording ? (
          <VoiceRecorderBar
            recorder={recorder}
            hold={hold}
            colors={colors}
            labels={labels}
            onDelete={() => recorder.cancel()}
            onTogglePause={() => recorder.pause()}
            onSend={() => void recorder.send()}
          />
        ) : (
          <>
            <Link to="/attach/$chatId" params={{ chatId }} layout={{ marginRight: 2 }}>
              <GlyphButton glyph={GLYPHS.plus} tint={palette.accent} label={t("Attach")} />
            </Link>
            <View {...stylex.props(composer.field)} layout={{ height: inputHeight }}>
              <TextInput
                ref={input}
                multiline
                placeholder={t("Message")}
                onTextChanged={(event) => change(event.text)}
                layout={{ flex: 1, height: inputHeight - 1, paddingLeft: 14, paddingRight: 2, paddingVertical: 2 }}
              />
              {stickers ? (
                <View layout={{ height: 35, justifyContent: "center", marginRight: 6 }}>
                  <GlyphButton glyph={GLYPHS.sticker} tint={palette.secondary} label={t("Stickers")} size={22} />
                </View>
              ) : null}
            </View>
            {action === "mic" ? (
              <GlyphButton glyph={GLYPHS.camera} tint={palette.accent} label={t("Camera")} onPress={openCamera} />
            ) : null}
          </>
        )}
        <View key="round" layout={{ height: 36, justifyContent: "center", marginLeft: 2 }}>
          {recording ? (
            <View layout={{ position: "absolute", bottom: 50, left: 0 }}>
              <VoiceLockHint hold={hold} colors={colors} labels={labels} />
            </View>
          ) : null}
          {action === "send" ? (
            <AccessibleView
              key="send"
              accessibilityLabel={t("Send")}
              accessibilityRole="button"
              layout={{ width: ROUND, height: ROUND, alignItems: "center", justifyContent: "center", marginBottom: -1 }}
              style={{ background: palette.accent, cornerRadius: ROUND / 2 }}
              gestureRecognizers={round}
            >
              <Icon icon={GLYPHS.send} size={18} color={0xffffffff} />
            </AccessibleView>
          ) : (
            // Held, the microphone records; it keeps its touch while the bar beside it changes.
            <AccessibleView
              key="mic"
              ref={mic}
              accessibilityLabel={t("Record voice message")}
              accessibilityRole="button"
              layout={{ width: ROUND, height: ROUND, alignItems: "center", justifyContent: "center", marginBottom: -1 }}
              style={{ background: recording ? palette.failed : palette.accent, cornerRadius: ROUND / 2 }}
            >
              <Icon icon={GLYPHS.mic} size={18} color={0xffffffff} />
            </AccessibleView>
          )}
        </View>
      </View>
    </View>
  );
}

/**
 * The conversation under the native navigation bar: the message list pinned to its newest
 * message, which scrolls under the bar, and the composer.
 */
export function ConversationScreen({ chat, peer }: { chat: ChatController; peer: ConversationPeer }) {
  const anchor = useSyncExternalStore(chat.subscribe, chat.getAnchor);
  const palette = useChatPalette();
  const t = useT();
  const { locale } = useLocale();
  const words = useMemo<DayWords>(
    () => ({
      today: t("Today"),
      yesterday: t("Yesterday"),
      weekdays: [t("Sun"), t("Mon"), t("Tue"), t("Wed"), t("Thu"), t("Fri"), t("Sat")],
      months: [
        t("Jan"),
        t("Feb"),
        t("Mar"),
        t("Apr"),
        t("May"),
        t("Jun"),
        t("Jul"),
        t("Aug"),
        t("Sep"),
        t("Oct"),
        t("Nov"),
        t("Dec"),
      ],
    }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the words change with the locale, not with t's identity
    [locale],
  );
  const renderers = useMemo(() => chatRenderers(chat, chat.engine.layout, palette, words), [chat, palette, words]);
  const box = useRef<ViewRef>(null);
  const keyboard = useKeyboardInset();
  const insets = useSafeAreaInsets();
  const wallpaperChoice = usePreferences((preferences) => preferences.wallpaper);
  const padding = useMemo(
    () => ({ paddingTop: LIST_PADDING.top + insets.top, paddingBottom: LIST_PADDING.bottom }),
    [insets.top],
  );
  chat.setTopInset(insets.top);

  useLayoutEffect(() => {
    chat.attachList(box.current);
    return () => chat.attachList(null);
  }, [chat]);
  // Paging starts once the first frame is on screen (see ChatController.startPaging).
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => chat.startPaging());
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [chat]);
  // One incoming message per second. The list follows it only when the reader is at the bottom.
  useEffect(() => {
    const timer = setInterval(() => {
      if (chat.autoIncoming) chat.receive();
    }, 1000);
    return () => clearInterval(timer);
  }, [chat]);
  // The keyboard changes the list's height: keep the newest message in view if it was.
  const keyboardOpen = keyboard > 0;
  useEffect(() => {
    chat.invalidateViewport();
    if (keyboardOpen && chat.isAtBottom()) chat.pinBottom();
  }, [keyboardOpen, chat]);

  // A long-pressed message: a haptic tick, then its actions in a native sheet.
  useEffect(() => {
    chat.onMessagePress = (row, view) => {
      haptics.impact("medium");
      const text = row.text === undefined ? undefined : row.text.slice(0, row.text.length - metaRoom(row.me).length);
      const actions: DialogAction[] = [];
      if (text !== undefined && text !== "") {
        actions.push({
          title: t("Copy"),
          onPress: () => {
            clipboard.set(text);
            // Android 13+ shows its own clipboard preview.
            if (Platform.OS === "ios") toast.success({ title: t("Copied"), position: "bottom" });
          },
        });
      }
      actions.push({
        title: t("Share"),
        onPress: () => {
          const shared =
            row.photo === undefined ? share({ message: text ?? "", anchor: view }) : sharePhoto(row.photo, view);
          shared.catch(() => toast.error({ title: t("Could not share the message") }));
        },
      });
      if (row.status === "failed") {
        actions.push({ title: t("Send again"), onPress: () => retrySent(chat, row.id) });
      }
      actions.push({ title: t("Cancel"), role: "cancel" });
      void ActionSheet.show({ actions });
    };
    return () => {
      chat.onMessagePress = undefined;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the actions' titles change with the locale
  }, [chat, locale]);

  const dismiss = useTap(useMemo(() => () => void Keyboard.dismiss().catch(() => {}), []));
  const onSend = useMemo(
    () => (text: string) => {
      haptics.impact("light");
      send(chat, peer.id, text);
    },
    [chat, peer.id],
  );
  const onVoice = useMemo(
    () => (recording: VoiceRecording) =>
      sendVoiceNote(chat, peer.id, {
        uri: recording.uri,
        durationMs: recording.durationMs,
        waveform: recording.waveform,
      }),
    [chat, peer.id],
  );

  return (
    <View layout={{ flex: 1 }} style={{ background: palette.paper }}>
      {wallpaperChoice === "plain" ? null : (
        <Image
          image={wallpaper}
          resizeMode="cover"
          layout={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          style={{ opacity: palette.wallpaperOpacity }}
        />
      )}
      <View ref={box} layout={{ flex: 1 }} gestureRecognizers={dismiss}>
        <List
          dataSource={chat.source}
          renderers={renderers}
          anchorItem={anchor}
          estimatedItemSize={48}
          contentContainerStyle={padding}
          onScroll={chat.onScroll}
          layout={{ flex: 1 }}
        />
      </View>
      <Composer chatId={peer.id} onSend={onSend} onVoice={onVoice} />
    </View>
  );
}
