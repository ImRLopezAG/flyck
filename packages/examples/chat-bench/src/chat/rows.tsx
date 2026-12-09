import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Image, Text, View, type Corner, type ListRenderers, type ViewRef } from "nitro-ui-renderer";
import { icons, photos, waves } from "./assets";
import { bindStatsEnabled, recordBind } from "./bindStats";
import type { ChatController } from "./controller";
import type { ChatRows, MessageRow } from "./engine";
import { dayLabel, dayNumber, wallNow } from "./format";
import {
  CAPTION_PADDING,
  DAY_HEIGHT,
  FONT_SIZE,
  META_FONT_SIZE,
  PHOTO_INSET,
  PHOTO_WIDTH,
  ROW_SIDE,
  TAIL_WIDTH,
  TEXT_PADDING,
  VOICE_HEIGHT,
  VOICE_WIDTH,
  rowGap,
  type ChatLayout,
} from "./metrics";
import { colors } from "./theme";

// Rows bind on the UI thread while the list scrolls, so a bind does as little as it can: every
// string is made when a page is prepared (engine.ts), every layout and style object here is made
// once per variant, and each bubble is one native view with its content inside.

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

// ---------- constant styles ----------
type Side = "in" | "out";
const sideOf = (row: MessageRow): Side => (row.me ? "out" : "in");
const background = { in: colors.incoming, out: colors.outgoing } as const;
const SHADOW = [{ offsetX: 0, offsetY: 0.5, blurRadius: 0.5, color: colors.shadow }];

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
/** A group's first bubble has a square corner where its tail joins. */
function bubbleStyle(side: Side, first: boolean) {
  return {
    background: background[side],
    cornerRadius: 8,
    maskedCorners: first
      ? side === "in"
        ? (["topRight", "bottomLeft", "bottomRight"] satisfies Corner[])
        : (["topLeft", "bottomLeft", "bottomRight"] satisfies Corner[])
      : undefined,
    boxShadow: SHADOW,
  };
}
const BUBBLE = {
  in: { first: bubbleStyle("in", true), rest: bubbleStyle("in", false) },
  out: { first: bubbleStyle("out", true), rest: bubbleStyle("out", false) },
};
const TAIL_LAYOUT = { width: TAIL_WIDTH, height: 13 };
const TAIL = {
  in: { image: icons.tailIn, style: { tintColor: background.in } },
  out: { image: icons.tailOut, style: { tintColor: background.out } },
};
const META_ROW = { flexDirection: "row" as const, alignItems: "center" as const };
const TICKS_LAYOUT = { width: 16, height: 11, marginLeft: 3 };
const TICKS_STYLE = { tintColor: colors.read };
const TICKS_ON_PHOTO = { tintColor: 0xffffffff };
const META_IN_TEXT = { position: "absolute" as const, right: 8, bottom: 5 };
const META_IN_CAPTION = { position: "absolute" as const, right: 5, bottom: 2 };
const META_ON_PHOTO = {
  layout: { position: "absolute" as const, right: 9, bottom: 9, paddingHorizontal: 6, paddingVertical: 2 },
  style: { background: 0x00000040, cornerRadius: 9 },
};
const PHOTO_STYLE = { cornerRadius: 6 };
const CAPTION = {
  paddingTop: CAPTION_PADDING.top,
  paddingBottom: CAPTION_PADDING.bottom,
  paddingHorizontal: CAPTION_PADDING.side,
};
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
  playStyle: { tintColor: colors.voicePlay },
  body: { flex: 1, marginLeft: 12, height: VOICE_HEIGHT, paddingTop: 7 },
  waveRow: { flexDirection: "row" as const, alignItems: "center" as const },
  dot: { width: 11, height: 11, marginRight: 3 },
  dotStyle: { background: colors.read, cornerRadius: 5.5 },
  wave: { flex: 1, height: 26 },
  waveStyle: { in: { tintColor: 0x0000004d }, out: { tintColor: 0x00000066 } },
  footer: { flexDirection: "row" as const, justifyContent: "space-between" as const, marginTop: 2 },
};
const DAY = {
  row: { height: DAY_HEIGHT, alignItems: "center" as const, justifyContent: "center" as const },
  pill: { paddingHorizontal: 10, paddingVertical: 4 },
  pillStyle: {
    background: colors.daySeparator,
    cornerRadius: 8,
    boxShadow: [{ offsetX: 0, offsetY: 0.5, blurRadius: 0.5, color: 0x0000001f }],
  },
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
  };
}
type Sized = ReturnType<typeof sizedLayouts>;

/** Day labels change only at midnight: made once per day and per today. */
const dayLabels = new Map<string, string>();
function cachedDayLabel(day: number) {
  const today = dayNumber(wallNow());
  const key = `${day}:${today}`;
  let label = dayLabels.get(key);
  if (label === undefined) dayLabels.set(key, (label = dayLabel(day, today)));
  return label;
}

// ---------- rows ----------
function Meta({ row, onPhoto = false }: { row: MessageRow; onPhoto?: boolean }) {
  return (
    <View layout={META_ROW}>
      <Text fontSize={META_FONT_SIZE} color={onPhoto ? 0xffffffff : colors.meta}>
        {row.time}
      </Text>
      {row.me ? (
        <Image
          image={icons.ticks}
          resizeMode="contain"
          layout={TICKS_LAYOUT}
          style={onPhoto ? TICKS_ON_PHOTO : TICKS_STYLE}
        />
      ) : null}
    </View>
  );
}

/** A row: the tail when the bubble starts a group, then the bubble, on the sender's side. */
function Row(props: { row: MessageRow; chat: ChatController; bubble: object; children: ReactNode }) {
  const { row, chat } = props;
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
  return (
    <View ref={ref} layout={ROW[side][variant]}>
      {row.first ? <Image image={TAIL[side].image} layout={TAIL_LAYOUT} style={TAIL[side].style} /> : null}
      <View layout={props.bubble} style={BUBBLE[side][variant]}>
        {props.children}
      </View>
    </View>
  );
}

function TextRow({ row, chat, sized }: { row: MessageRow; chat: ChatController; sized: Sized }) {
  return (
    <Row row={row} chat={chat} bubble={sized.text}>
      <Text fontSize={FONT_SIZE}>{row.text}</Text>
      <View layout={META_IN_TEXT}>
        <Meta row={row} />
      </View>
    </Row>
  );
}

function PhotoRow({ row, chat, sized }: { row: MessageRow; chat: ChatController; sized: Sized }) {
  return (
    <Row row={row} chat={chat} bubble={sized.photo}>
      <Image image={photos[row.photo!]!} recyclingKey={row.photo} layout={row.photoLayout} style={PHOTO_STYLE} />
      {row.text === undefined ? (
        <View layout={META_ON_PHOTO.layout} style={META_ON_PHOTO.style}>
          <Meta row={row} onPhoto />
        </View>
      ) : (
        <View layout={CAPTION}>
          <Text fontSize={FONT_SIZE}>{row.text}</Text>
          <View layout={META_IN_CAPTION}>
            <Meta row={row} />
          </View>
        </View>
      )}
    </Row>
  );
}

function VoiceRow({ row, chat }: { row: MessageRow; chat: ChatController }) {
  const side = sideOf(row);
  return (
    <Row row={row} chat={chat} bubble={VOICE.bubble}>
      <Image image={icons.play} resizeMode="contain" layout={VOICE.play} style={VOICE.playStyle} />
      <View layout={VOICE.body}>
        <View layout={VOICE.waveRow}>
          <View layout={VOICE.dot} style={VOICE.dotStyle} />
          <Image
            image={waves[row.id % waves.length]!}
            resizeMode="stretch"
            layout={VOICE.wave}
            style={VOICE.waveStyle[side]}
          />
        </View>
        <View layout={VOICE.footer}>
          <Text fontSize={META_FONT_SIZE} color={colors.meta}>
            {row.durationLabel}
          </Text>
          <Meta row={row} />
        </View>
      </View>
    </Row>
  );
}

/** The List renderers. Binding a row also tells the controller, which pages near an edge. */
export function chatRenderers(chat: ChatController, layout: ChatLayout): ListRenderers<ChatRows> {
  const sized = sizedLayouts(layout);
  return {
    day: ({ item, index }) => {
      chat.bound(index);
      return (
        <View layout={DAY.row}>
          <View layout={DAY.pill} style={DAY.pillStyle}>
            <Text fontSize={12.5} fontWeight="medium" color={colors.dayText}>
              {cachedDayLabel(item.data.day)}
            </Text>
          </View>
        </View>
      );
    },
    text: ({ item, index }) => {
      const start = now();
      chat.bound(index);
      return timed("text", start, <TextRow row={item.data} chat={chat} sized={sized} />);
    },
    photo: ({ item, index }) => {
      const start = now();
      chat.bound(index);
      return timed("photo", start, <PhotoRow row={item.data} chat={chat} sized={sized} />);
    },
    voice: ({ item, index }) => {
      const start = now();
      chat.bound(index);
      return timed("voice", start, <VoiceRow row={item.data} chat={chat} />);
    },
  };
}
