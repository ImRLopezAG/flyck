import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Image, Text, View, type ListRenderers, type ViewRef } from "nitro-ui-renderer";
import { icons, photos, waves } from "./assets";
import type { ChatController } from "./controller";
import type { ChatRows, MessageRow } from "./engine";
import { dayLabel, dayNumber, duration, wallNow } from "./format";
import {
  CAPTION_PADDING,
  DAY_HEIGHT,
  FONT_SIZE,
  META_FONT_SIZE,
  PHOTO_INSET,
  PHOTO_WIDTH,
  ROW_SIDE,
  TEXT_PADDING,
  VOICE_HEIGHT,
  VOICE_WIDTH,
  rowGap,
  type ChatLayout,
} from "./metrics";
import { colors } from "./theme";

function Meta({ row, onPhoto = false }: { row: MessageRow; onPhoto?: boolean }) {
  const tint = onPhoto ? 0xffffffff : undefined;
  return (
    <View layout={{ flexDirection: "row", alignItems: "center" }}>
      <Text fontSize={META_FONT_SIZE} color={tint ?? colors.meta}>
        {row.time}
      </Text>
      {row.me ? (
        <Image
          image={icons.ticks}
          resizeMode="contain"
          layout={{ width: 16, height: 11, marginLeft: 3 }}
          style={{ tintColor: tint ?? colors.read }}
        />
      ) : null}
    </View>
  );
}

/** A message bubble on its side of the row, with a tail when it starts a group. */
function Bubble(props: {
  row: MessageRow;
  layout: ChatLayout;
  chat: ChatController;
  width?: number;
  children: ReactNode;
}) {
  const { row, layout, chat, width, children } = props;
  const ref = useRef<ViewRef>(null);
  const key = `${row.id}`;
  // Rows report their views so the controller can tell whether the newest message is on screen.
  useLayoutEffect(() => {
    const view = ref.current;
    if (view === null) return;
    chat.trackRow(key, view);
    return () => chat.untrackRow(key, view);
  }, [chat, key]);
  const background = row.me ? colors.outgoing : colors.incoming;
  return (
    <View
      ref={ref}
      layout={{
        paddingTop: rowGap(row.first),
        paddingHorizontal: ROW_SIDE,
        alignItems: row.me ? "flex-end" : "flex-start",
      }}
    >
      <View layout={{ maxWidth: layout.bubbleMax, width }}>
        <View
          layout={{ width }}
          style={{
            background,
            cornerRadius: 8,
            maskedCorners: row.first
              ? row.me
                ? ["topLeft", "bottomLeft", "bottomRight"]
                : ["topRight", "bottomLeft", "bottomRight"]
              : undefined,
            boxShadow: [{ offsetX: 0, offsetY: 0.5, blurRadius: 0.5, color: colors.shadow }],
          }}
        >
          {children}
        </View>
        {row.first ? (
          <Image
            image={row.me ? icons.tailOut : icons.tailIn}
            layout={{ position: "absolute", top: 0, width: 8, height: 13, ...(row.me ? { right: -8 } : { left: -8 }) }}
            style={{ tintColor: background }}
          />
        ) : null}
      </View>
    </View>
  );
}

function TextBubble({ row, ...rest }: { row: MessageRow; layout: ChatLayout; chat: ChatController }) {
  return (
    <Bubble row={row} {...rest}>
      <View
        layout={{
          paddingTop: TEXT_PADDING.top,
          paddingBottom: TEXT_PADDING.bottom,
          paddingHorizontal: TEXT_PADDING.side,
        }}
      >
        <Text fontSize={FONT_SIZE}>{row.text}</Text>
        <View layout={{ position: "absolute", right: 8, bottom: 5 }}>
          <Meta row={row} />
        </View>
      </View>
    </Bubble>
  );
}

function PhotoBubble({ row, ...rest }: { row: MessageRow; layout: ChatLayout; chat: ChatController }) {
  return (
    <Bubble row={row} width={PHOTO_WIDTH + 2 * PHOTO_INSET} {...rest}>
      <View layout={{ padding: PHOTO_INSET }}>
        <Image
          image={photos[row.photo!]!}
          recyclingKey={row.photo}
          layout={{ width: PHOTO_WIDTH, height: row.photoHeight, overflow: "hidden" }}
          style={{ cornerRadius: 6 }}
        />
        {row.text === undefined ? (
          <View
            layout={{ position: "absolute", right: 9, bottom: 9, paddingHorizontal: 6, paddingVertical: 2 }}
            style={{ background: 0x00000040, cornerRadius: 9 }}
          >
            <Meta row={row} onPhoto />
          </View>
        ) : (
          <View
            layout={{
              paddingTop: CAPTION_PADDING.top,
              paddingBottom: CAPTION_PADDING.bottom,
              paddingHorizontal: CAPTION_PADDING.side,
            }}
          >
            <Text fontSize={FONT_SIZE}>{row.text}</Text>
            <View layout={{ position: "absolute", right: 5, bottom: 2 }}>
              <Meta row={row} />
            </View>
          </View>
        )}
      </View>
    </Bubble>
  );
}

function VoiceBubble({ row, ...rest }: { row: MessageRow; layout: ChatLayout; chat: ChatController }) {
  return (
    <Bubble row={row} width={VOICE_WIDTH} {...rest}>
      <View
        layout={{ height: VOICE_HEIGHT, flexDirection: "row", alignItems: "center", paddingLeft: 12, paddingRight: 10 }}
      >
        <Image
          image={icons.play}
          resizeMode="contain"
          layout={{ width: 20, height: 22 }}
          style={{ tintColor: colors.voicePlay }}
        />
        <View layout={{ flex: 1, marginLeft: 12, height: VOICE_HEIGHT, paddingTop: 7 }}>
          <View layout={{ flexDirection: "row", alignItems: "center" }}>
            <View
              layout={{ width: 11, height: 11, marginRight: 3 }}
              style={{ background: colors.read, cornerRadius: 5.5 }}
            />
            <Image
              image={waves[row.id % waves.length]!}
              resizeMode="stretch"
              layout={{ flex: 1, height: 26 }}
              style={{ tintColor: row.me ? 0x00000066 : 0x0000004d }}
            />
          </View>
          <View layout={{ flexDirection: "row", justifyContent: "space-between", marginTop: 2 }}>
            <Text fontSize={META_FONT_SIZE} color={colors.meta}>
              {duration(row.duration ?? 0)}
            </Text>
            <Meta row={row} />
          </View>
        </View>
      </View>
    </Bubble>
  );
}

/** The List renderers. Binding a row also tells the controller, which pages near an edge. */
export function chatRenderers(chat: ChatController, layout: ChatLayout): ListRenderers<ChatRows> {
  return {
    day: ({ item, index }) => {
      chat.bound(index);
      return (
        <View layout={{ height: DAY_HEIGHT, alignItems: "center", justifyContent: "center" }}>
          <View
            layout={{ paddingHorizontal: 10, paddingVertical: 4 }}
            style={{
              background: colors.daySeparator,
              cornerRadius: 8,
              boxShadow: [{ offsetX: 0, offsetY: 0.5, blurRadius: 0.5, color: 0x0000001f }],
            }}
          >
            <Text fontSize={12.5} fontWeight="medium" color={colors.dayText}>
              {dayLabel(item.data.day, dayNumber(wallNow()))}
            </Text>
          </View>
        </View>
      );
    },
    text: ({ item, index }) => {
      chat.bound(index);
      return <TextBubble row={item.data} layout={layout} chat={chat} />;
    },
    photo: ({ item, index }) => {
      chat.bound(index);
      return <PhotoBubble row={item.data} layout={layout} chat={chat} />;
    },
    voice: ({ item, index }) => {
      chat.bound(index);
      return <VoiceBubble row={item.data} layout={layout} chat={chat} />;
    },
  };
}
