import { useT } from "@flyck/i18n";
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Icon, ProgressView } from "@flyck/ui";
import { useVoicePlayer } from "@flyck/device/audio";
import { VoiceNote } from "@flyck/device/audio/ui";
import { fileImage } from "../../../../../../components/ui";
import {
  Image,
  LongPressGestureRecognizer,
  TapGestureRecognizer,
  Text,
  View,
  type Corner,
  type ListRenderers,
  type ViewRef,
} from "nitro-ui-renderer";
import { icons, photos, waves } from "../../../../../../lib/assets";
import { bindStatsEnabled, recordBind } from "../helpers/bind-stats";
import type { ChatController } from "../../../../../modules/helpers/controller";
import type { ChatRows, MessageRow } from "../../../../../modules/helpers/engine";
import { dayLabel, dayNumber, ENGLISH_DAY_WORDS, wallNow, type DayWords } from "../../../../../modules/helpers/format";
import {
  CAPTION_PADDING,
  DAY_HEIGHT,
  META_FONT_SIZE,
  PHOTO_INSET,
  PHOTO_WIDTH,
  ROW_SIDE,
  SHARE_BUTTON,
  TAIL_WIDTH,
  TEXT_PADDING,
  VOICE_HEIGHT,
  VOICE_WIDTH,
  rowGap,
  type ChatLayout,
} from "../../../../../modules/helpers/metrics";
import { RichText } from "./rich-text-view";
import { sharePhoto } from "../helpers/share-photo";
import type { ChatPalette } from "../helpers/theme";

// Rows bind on the UI thread while the list scrolls, so a bind does as little as it can: every
// string and every formatted run is made when a page is prepared (engine.ts), every layout and
// style object here is made once per palette and variant, and each bubble is one native view with
// its content inside.

/** Debug builds: records how long a row took from its render to its commit. */
function BindTimer({ type, start }: { type: string; start: number }) {
  useLayoutEffect(() => {
    recordBind(type, performance.now() - start);
  });
  return null;
}
const timed = (type: string, start: number, row: ReactNode) =>
  start < 0 ? (
    row
  ) : (
    <>
      {row}
      <BindTimer type={type} start={start} />
    </>
  );
const now = () => (bindStatsEnabled() ? performance.now() : -1);

type Side = "in" | "out";
const sideOf = (row: MessageRow): Side => (row.me ? "out" : "in");

/** The row: the bubble on its side, with room for the tail beside it, tail or not. */
function rowLayout(side: Side, first: boolean) {
  const near = ROW_SIDE - TAIL_WIDTH;
  return {
    flexDirection: side === "in" ? ("row" as const) : ("row-reverse" as const),
    alignItems: "flex-start" as const,
    paddingTop: rowGap(first),
    paddingLeft: side === "in" && !first ? ROW_SIDE : near,
    paddingRight: side === "out" && !first ? ROW_SIDE : near,
  };
}
const ROW = {
  in: { first: rowLayout("in", true), rest: rowLayout("in", false) },
  out: { first: rowLayout("out", true), rest: rowLayout("out", false) },
};
const TAIL_LAYOUT = { width: TAIL_WIDTH, height: 13 };
const META_ROW = { flexDirection: "row" as const, alignItems: "center" as const };
const TICKS_LAYOUT = { width: 16, height: 11, marginLeft: 3 };
const META_IN_TEXT = { position: "absolute" as const, right: 8, bottom: 5 };
const META_IN_CAPTION = { position: "absolute" as const, right: 5, bottom: 2 };
const PHOTO_RADIUS = 12;
const META_ON_PHOTO = {
  layout: { position: "absolute" as const, right: 8, bottom: 8, paddingHorizontal: 7, paddingVertical: 3 },
  // A scrim under the time keeps it legible on any photo.
  style: { background: 0x00000059, cornerRadius: 10 },
};
const PHOTO_STYLE = { cornerRadius: PHOTO_RADIUS - PHOTO_INSET };
/** The upload's bar and percentage, on a scrim across the bottom of a sent photo. */
const UPLOAD = {
  layout: {
    position: "absolute" as const,
    left: 8,
    right: 8,
    bottom: 34,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  style: { background: 0x00000080, cornerRadius: 10 },
};
/** A video's mark: the play glyph in a dark circle over the frame. */
const VIDEO_MARK = {
  layout: {
    position: "absolute" as const,
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  circle: { width: 52, height: 52, alignItems: "center" as const, justifyContent: "center" as const },
  circleStyle: { background: 0x00000080, cornerRadius: 26 },
  play: { width: 22, height: 22, marginLeft: 3 },
};

/** A sent video has no decodable frame here: its tile is dark, with the play mark. */
function SentMedia({ row }: { row: MessageRow }) {
  if (row.video === true) {
    return (
      <View layout={row.photoLayout} style={{ ...PHOTO_STYLE, background: 0x1c2b33ff }}>
        <View layout={VIDEO_MARK.layout}>
          <View layout={VIDEO_MARK.circle} style={VIDEO_MARK.circleStyle}>
            <Image image={icons.play} resizeMode="contain" layout={VIDEO_MARK.play} style={{ tintColor: 0xffffffff }} />
          </View>
        </View>
      </View>
    );
  }
  return (
    <Image
      image={fileImage(row.mediaPath!)}
      recyclingKey={row.mediaPath}
      resizeMode="cover"
      layout={row.photoLayout}
      style={PHOTO_STYLE}
    />
  );
}

/** How much of a sent photo or video has uploaded: a native bar and the percentage. */
function UploadProgress({ progress }: { progress: number }) {
  const t = useT();
  const percent = Math.round(progress * 100);
  return (
    <View layout={UPLOAD.layout} style={UPLOAD.style}>
      <Text fontSize={12} color={0xffffffff} numberOfLines={1} iosRenderer="core-text">
        {t("Uploading… {percent}%", { percent })}
      </Text>
      <ProgressView value={progress} color={0xffffffff} />
    </View>
  );
}
const CAPTION = {
  paddingTop: CAPTION_PADDING.top,
  paddingBottom: CAPTION_PADDING.bottom,
  paddingHorizontal: CAPTION_PADDING.side,
};
/** The round share button sits beside a photo's bubble, centred on it. */
const SHARE = {
  row: { alignSelf: "center" as const, marginHorizontal: 8 },
  button: {
    width: SHARE_BUTTON,
    height: SHARE_BUTTON,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
};
const DAY = {
  row: { height: DAY_HEIGHT, alignItems: "center" as const, justifyContent: "center" as const },
  pill: { paddingHorizontal: 10, paddingVertical: 4 },
};

/** Every style that depends on the palette, made once per palette. */
function paletteStyles(palette: ChatPalette) {
  const background = { in: palette.incoming, out: palette.outgoing } as const;
  const shadow = [{ offsetX: 0, offsetY: 0.5, blurRadius: 0.5, color: palette.shadow }];
  /** A group's first bubble has a square corner where its tail joins. */
  const bubble = (side: Side, first: boolean, radius: number) => ({
    background: background[side],
    cornerRadius: radius,
    maskedCorners: first
      ? side === "in"
        ? (["topRight", "bottomLeft", "bottomRight"] satisfies Corner[])
        : (["topLeft", "bottomLeft", "bottomRight"] satisfies Corner[])
      : undefined,
    boxShadow: shadow,
  });
  const bubbles = (radius: number) => ({
    in: { first: bubble("in", true, radius), rest: bubble("in", false, radius) },
    out: { first: bubble("out", true, radius), rest: bubble("out", false, radius) },
  });
  return {
    palette,
    bubble: bubbles(10),
    photoBubble: bubbles(PHOTO_RADIUS),
    tail: {
      in: { image: icons.tailIn, style: { tintColor: background.in } },
      out: { image: icons.tailOut, style: { tintColor: background.out } },
    },
    ticks: {
      read: { tintColor: palette.read },
      delivered: { tintColor: palette.delivered },
      failed: { tintColor: palette.failed },
    },
    ticksOnPhoto: { tintColor: 0xffffffff },
    share: { background: palette.mediaButton, cornerRadius: SHARE_BUTTON / 2 },
    voice: {
      playStyle: { tintColor: palette.voicePlay },
      dotStyle: { background: palette.read, cornerRadius: 5.5 },
      waveStyle: { in: { tintColor: palette.voicePlay }, out: { tintColor: palette.voicePlay } },
    },
    dayPill: {
      background: palette.daySeparator,
      cornerRadius: 8,
      boxShadow: [{ offsetX: 0, offsetY: 0.5, blurRadius: 0.5, color: 0x0000001f }],
    },
  };
}
type Styles = ReturnType<typeof paletteStyles>;

const VOICE = {
  bubble: {
    width: VOICE_WIDTH,
    height: VOICE_HEIGHT,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingLeft: 12,
    paddingRight: 10,
  },
  play: { width: 20, height: 22 },
  body: { flex: 1, marginLeft: 12, height: VOICE_HEIGHT, paddingTop: 7 },
  waveRow: { flexDirection: "row" as const, alignItems: "center" as const },
  dot: { width: 11, height: 11, marginRight: 3 },
  wave: { flex: 1, height: 26 },
  footer: { flexDirection: "row" as const, justifyContent: "space-between" as const, marginTop: 2 },
};

/** Layouts that depend on the window's width, made once per list. */
function sizedLayouts(layout: ChatLayout) {
  return {
    text: {
      maxWidth: layout.bubbleMax,
      paddingTop: TEXT_PADDING.top,
      paddingBottom: TEXT_PADDING.bottom,
      paddingHorizontal: TEXT_PADDING.side,
    },
    photo: { width: PHOTO_WIDTH + 2 * PHOTO_INSET, padding: PHOTO_INSET },
    fontSize: layout.fontSize,
  };
}
type Sized = ReturnType<typeof sizedLayouts>;

/** Day labels change only at midnight: made once per day and per today. */
const dayLabels = new WeakMap<DayWords, Map<string, string>>();
function cachedDayLabel(day: number, words: DayWords) {
  const today = dayNumber(wallNow());
  const key = `${day}:${today}`;
  let cache = dayLabels.get(words);
  if (cache === undefined) dayLabels.set(words, (cache = new Map()));
  let label = cache.get(key);
  if (label === undefined) cache.set(key, (label = dayLabel(day, today, words)));
  return label;
}

// ---------- rows ----------
function Meta({ row, styles, onPhoto = false }: { row: MessageRow; styles: Styles; onPhoto?: boolean }) {
  return (
    <View layout={META_ROW}>
      <Text
        fontSize={META_FONT_SIZE}
        color={onPhoto ? 0xffffffff : styles.palette.meta}
        numberOfLines={1}
        iosRenderer="core-text"
      >
        {row.time}
      </Text>
      {row.me ? (
        <Image
          image={row.status === "pending" ? icons.clock : row.status === "failed" ? icons.alert : icons.ticks}
          resizeMode="contain"
          layout={TICKS_LAYOUT}
          style={
            row.status === "failed"
              ? styles.ticks.failed
              : onPhoto
                ? styles.ticksOnPhoto
                : row.read
                  ? styles.ticks.read
                  : styles.ticks.delivered
          }
        />
      ) : null}
    </View>
  );
}

/** A row: the tail when the bubble starts a group, then the bubble, on the sender's side. */
function Row(props: {
  row: MessageRow;
  chat: ChatController;
  styles: Styles;
  bubble: object;
  bubbleStyles?: Styles["bubble"];
  after?: ReactNode;
  children: ReactNode;
}) {
  const { row, chat, styles } = props;
  const ref = useRef<ViewRef>(null);
  const key = `${row.id}`;
  // Tests read rows' on-screen frames through the controller.
  useLayoutEffect(() => {
    const view = ref.current;
    if (view === null) return;
    chat.trackRow(key, view);
    return () => chat.untrackRow(key, view);
  }, [chat, key]);
  const side = sideOf(row);
  const variant = row.first ? "first" : "rest";
  // A long press on the bubble opens the message's actions: copy, share, send again. One
  // recognizer per cell: a recycled cell binds a new row without making a new native object.
  const current = useRef(row);
  current.current = row;
  const press = useMemo(() => {
    const recognizer = new LongPressGestureRecognizer();
    recognizer.onLongPress = (_, view) => chat.onMessagePress?.(current.current, view);
    return [recognizer];
  }, [chat]);
  return (
    <View ref={ref} layout={ROW[side][variant]}>
      {row.first ? (
        <Image image={styles.tail[side].image} layout={TAIL_LAYOUT} style={styles.tail[side].style} />
      ) : null}
      <View
        layout={props.bubble}
        style={(props.bubbleStyles ?? styles.bubble)[side][variant]}
        gestureRecognizers={press}
      >
        {props.children}
      </View>
      {props.after}
    </View>
  );
}

/** A message's text: a plain Text, or RichText at its measured size when it is formatted. */
function Body({ row, styles, fontSize }: { row: MessageRow; styles: Styles; fontSize: number }) {
  if (row.rich !== undefined && row.richWidth !== undefined) {
    return (
      <RichText
        runs={row.rich}
        fontSize={fontSize}
        color={styles.palette.text}
        linkColor={styles.palette.link}
        codeBackground={styles.palette.codeBackground}
        layout={{ width: row.richWidth, height: row.richHeight! }}
      />
    );
  }
  // Messages wrap, so they keep the label renderer even when they fit on one line.
  return (
    <Text fontSize={fontSize} color={styles.palette.text} iosRenderer="label">
      {row.text}
    </Text>
  );
}

function TextRow({
  row,
  chat,
  sized,
  styles,
}: {
  row: MessageRow;
  chat: ChatController;
  sized: Sized;
  styles: Styles;
}) {
  return (
    <Row row={row} chat={chat} styles={styles} bubble={sized.text}>
      <Body row={row} styles={styles} fontSize={sized.fontSize} />
      <View layout={META_IN_TEXT}>
        <Meta row={row} styles={styles} />
      </View>
    </Row>
  );
}

/** The round share button beside a photo: opens the system share sheet with the image. */
function ShareButton({ photo, styles }: { photo: string; styles: Styles }) {
  const t = useT();
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = (_, view) =>
      void sharePhoto(photo, view).catch((error: unknown) => console.warn("Sharing the photo failed", error));
    return [tap];
  }, [photo]);
  return (
    <View layout={SHARE.row}>
      <View layout={SHARE.button} style={styles.share} gestureRecognizers={gestures}>
        <Icon
          icon={{ ios: "arrowshape.turn.up.right.fill", android: "flyck_symbol_share" }}
          size={15}
          color={styles.palette.mediaButtonIcon}
          accessibilityLabel={t("Share photo")}
        />
      </View>
    </View>
  );
}

function PhotoRow({
  row,
  chat,
  sized,
  styles,
}: {
  row: MessageRow;
  chat: ChatController;
  sized: Sized;
  styles: Styles;
}) {
  return (
    <Row
      row={row}
      chat={chat}
      styles={styles}
      bubble={sized.photo}
      bubbleStyles={styles.photoBubble}
      {...(row.photo === undefined ? {} : { after: <ShareButton photo={row.photo} styles={styles} /> })}
    >
      {row.mediaPath === undefined ? (
        <Image image={photos[row.photo!]!} recyclingKey={row.photo} layout={row.photoLayout} style={PHOTO_STYLE} />
      ) : (
        <SentMedia row={row} />
      )}
      {row.progress === undefined ? null : <UploadProgress progress={row.progress} />}
      {row.text === undefined ? (
        <View layout={META_ON_PHOTO.layout} style={META_ON_PHOTO.style}>
          <Meta row={row} styles={styles} onPhoto />
        </View>
      ) : (
        <View layout={CAPTION}>
          <Body row={row} styles={styles} fontSize={sized.fontSize} />
          <View layout={META_IN_CAPTION}>
            <Meta row={row} styles={styles} />
          </View>
        </View>
      )}
    </Row>
  );
}

/** The voice note's waveform width: the bubble less its padding, the play button and the gap. */
const RECORDED_WAVE = VOICE_WIDTH - 12 - 10 - 32 - 10;

/** A voice message the user recorded: plays its file, with a waveform to drag or tap to seek. */
function RecordedVoice({ row, styles }: { row: MessageRow; styles: Styles }) {
  const t = useT();
  const player = useVoicePlayer(row.mediaPath!, { knownDurationMs: (row.duration ?? 0) * 1000 });
  const palette = styles.palette;
  return (
    <VoiceNote
      player={player}
      waveform={row.waveform ?? []}
      waveformWidth={RECORDED_WAVE}
      colors={{ accent: palette.read, bar: palette.voicePlay, secondary: palette.meta, onButton: 0xffffffff }}
      labels={{ play: t("Play voice message"), pause: t("Pause") }}
      meta={<Meta row={row} styles={styles} />}
    />
  );
}

function VoiceRow({ row, chat, styles }: { row: MessageRow; chat: ChatController; styles: Styles }) {
  const side = sideOf(row);
  if (row.mediaPath !== undefined) {
    return (
      <Row row={row} chat={chat} styles={styles} bubble={VOICE.bubble}>
        <RecordedVoice row={row} styles={styles} />
      </Row>
    );
  }
  return (
    <Row row={row} chat={chat} styles={styles} bubble={VOICE.bubble}>
      <Image image={icons.play} resizeMode="contain" layout={VOICE.play} style={styles.voice.playStyle} />
      <View layout={VOICE.body}>
        <View layout={VOICE.waveRow}>
          <View layout={VOICE.dot} style={styles.voice.dotStyle} />
          <Image
            image={waves[row.id % waves.length]!}
            resizeMode="stretch"
            layout={VOICE.wave}
            style={styles.voice.waveStyle[side]}
          />
        </View>
        <View layout={VOICE.footer}>
          <Text fontSize={META_FONT_SIZE} color={styles.palette.meta} numberOfLines={1} iosRenderer="core-text">
            {row.durationLabel!}
          </Text>
          <Meta row={row} styles={styles} />
        </View>
      </View>
    </Row>
  );
}

/** The List renderers for a palette. Binding a row also tells the controller, which pages near an edge. */
export function chatRenderers(
  chat: ChatController,
  layout: ChatLayout,
  palette: ChatPalette,
  words: DayWords = ENGLISH_DAY_WORDS,
): ListRenderers<ChatRows> {
  const sized = sizedLayouts(layout);
  const styles = paletteStyles(palette);
  return {
    day: ({ item, getIndex }) => {
      chat.bound(getIndex());
      return (
        <View layout={DAY.row}>
          <View layout={DAY.pill} style={styles.dayPill}>
            <Text fontSize={12.5} fontWeight="medium" color={palette.dayText} numberOfLines={1} iosRenderer="core-text">
              {cachedDayLabel(item.data.day, words)}
            </Text>
          </View>
        </View>
      );
    },
    text: ({ item, getIndex }) => {
      const start = now();
      chat.bound(getIndex());
      return timed("text", start, <TextRow row={item.data} chat={chat} sized={sized} styles={styles} />);
    },
    photo: ({ item, getIndex }) => {
      const start = now();
      chat.bound(getIndex());
      return timed("photo", start, <PhotoRow row={item.data} chat={chat} sized={sized} styles={styles} />);
    },
    voice: ({ item, getIndex }) => {
      const start = now();
      chat.bound(getIndex());
      return timed("voice", start, <VoiceRow row={item.data} chat={chat} styles={styles} />);
    },
  };
}
