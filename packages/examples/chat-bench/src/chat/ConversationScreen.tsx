import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, useRouter } from "flyck";
import { List } from "@flyck/ui";
import {
  Image,
  Keyboard,
  TapGestureRecognizer,
  Text,
  TextInput,
  View,
  useKeyboardInset,
  useSafeAreaInsets,
  type TextInputRef,
  type ViewRef,
} from "nitro-ui-renderer";
import { icons, wallpaper } from "./assets";
import { LIST_PADDING, type ChatController } from "./controller";
import { textMetrics } from "./conversation";
import type { Avatar } from "../app/directory";
import { chatRenderers } from "./rows";
import { colors } from "./theme";

function useTap(onTap: () => void) {
  return useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = onTap;
    return [tap];
  }, [onTap]);
}

function Icon(props: { image: (typeof icons)[keyof typeof icons]; width: number; height: number; onTap?: () => void }) {
  const { onTap } = props;
  const gestures = useMemo(() => {
    if (onTap === undefined) return undefined;
    const tap = new TapGestureRecognizer();
    tap.onTap = onTap;
    return [tap];
  }, [onTap]);
  return (
    <Image
      image={props.image}
      resizeMode="contain"
      layout={{ width: props.width, height: props.height }}
      style={{ tintColor: colors.accent }}
      gestureRecognizers={gestures}
    />
  );
}

/** Who the conversation is with, as its header shows them. */
export interface ConversationPeer {
  id: string;
  title: string;
  subtitle: string;
  avatar: Avatar;
}

function Header({ peer }: { peer: ConversationPeer }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const back = useMemo(
    () => () => {
      if (router.history.canGoBack()) router.history.back();
      else void router.navigate({ to: "/chats" });
    },
    [router],
  );
  const backTap = useTap(back);
  return (
    <View style={{ background: colors.bar }} layout={{ paddingTop: insets.top }}>
      <View layout={{ height: 52, flexDirection: "row", alignItems: "center", paddingLeft: 8, paddingRight: 16 }}>
        <View layout={{ flexDirection: "row", alignItems: "center", height: 44 }} gestureRecognizers={backTap}>
          <Icon image={icons.back} width={22} height={26} />
          <Text fontSize={17} color={colors.accent} layout={{ marginRight: 8 }}>
            Chats
          </Text>
        </View>
        <Link
          to="/contact/$chatId"
          params={{ chatId: peer.id }}
          layout={{ flex: 1, flexDirection: "row", alignItems: "center" }}
        >
          <Image
            image={peer.avatar}
            layout={{ width: 36, height: 36, overflow: "hidden" }}
            style={{ cornerRadius: 18 }}
          />
          <View layout={{ flex: 1, marginLeft: 9 }}>
            <Text fontSize={16.5} fontWeight="semibold" numberOfLines={1}>
              {peer.title}
            </Text>
            <Text fontSize={12.5} color={colors.secondary} numberOfLines={1}>
              {peer.subtitle}
            </Text>
          </View>
        </Link>
        <Icon image={icons.video} width={26} height={22} />
        <View layout={{ width: 24 }} />
        <Icon image={icons.phone} width={21} height={21} />
      </View>
      <View layout={{ height: 0.33 }} style={{ background: colors.hairline }} />
    </View>
  );
}

const INPUT_FONT = 17;
const INPUT_MIN = 36;
const INPUT_MAX = 120;
/** Vertical space around the text inside the pill. */
const INPUT_VPAD = 16;
/**
 * Horizontal space beside the input's text: bar padding (20), the plus button (34), the
 * sticker button (30), the text's own padding (16) and the camera and mic (77).
 */
const COMPOSER_CHROME = 20 + 34 + 30 + 16 + 77;

function Composer({ chatId, onSend }: { chatId: string; onSend: (text: string) => void }) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const input = useRef<TextInputRef>(null);
  const [hasText, setHasText] = useState(false);
  // A multiline input has no intrinsic height that follows its text, so the pill is sized from
  // the measured text: one line at rest, growing to MAX_LINES then scrolling inside.
  const [inputHeight, setInputHeight] = useState(INPUT_MIN);
  const resize = (text: string) => {
    const metrics = textMetrics();
    const width = metrics.windowWidth - COMPOSER_CHROME;
    const [measured = 0] = text === "" ? [0] : metrics.heights([text], INPUT_FONT, width);
    setInputHeight(Math.min(INPUT_MAX, Math.max(INPUT_MIN, Math.ceil(measured) + INPUT_VPAD)));
  };
  const send = useTap(
    useMemo(
      () => () => {
        const text = input.current?.text.trim() ?? "";
        if (text === "") return;
        onSend(text);
        input.current?.setText("");
        setHasText(false);
        setInputHeight(INPUT_MIN);
      },
      [onSend],
    ),
  );
  // The route pads the screen by the keyboard's height; the home indicator hides behind the keyboard.
  const bottom = 6 + (keyboard > 0 ? 0 : insets.bottom);
  return (
    <View style={{ background: colors.bar }}>
      <View layout={{ height: 0.33 }} style={{ background: colors.hairline }} />
      <View
        layout={{
          flexDirection: "row",
          alignItems: "flex-end",
          paddingTop: 6,
          paddingBottom: bottom,
          paddingHorizontal: 10,
        }}
      >
        <Link
          to="/attach/$chatId"
          params={{ chatId }}
          layout={{ height: 36, justifyContent: "center", marginRight: 10 }}
        >
          <Icon image={icons.plus} width={24} height={24} />
        </Link>
        <View
          layout={{ flex: 1, flexDirection: "row", alignItems: "flex-end", borderWidth: 0.5, height: inputHeight }}
          style={{ background: 0xffffffff, borderColor: 0xd1d1d6ff, cornerRadius: 18 }}
        >
          <TextInput
            ref={input}
            multiline
            placeholder="Message"
            onTextChanged={(change) => {
              setHasText(change.text.trim() !== "");
              resize(change.text);
            }}
            layout={{ flex: 1, height: inputHeight - 1, paddingLeft: 12, paddingRight: 4, paddingVertical: 2 }}
          />
          <View layout={{ height: 35, justifyContent: "center", marginRight: 9 }}>
            <Icon image={icons.sticker} width={21} height={21} />
          </View>
        </View>
        {hasText ? (
          <View layout={{ height: 36, justifyContent: "center", marginLeft: 10 }}>
            <View
              layout={{ width: 34, height: 34, alignItems: "center", justifyContent: "center" }}
              style={{ background: colors.accent, cornerRadius: 17 }}
              gestureRecognizers={send}
            >
              <Image
                image={icons.send}
                resizeMode="contain"
                layout={{ width: 18, height: 18 }}
                style={{ tintColor: 0xffffffff }}
              />
            </View>
          </View>
        ) : (
          <View layout={{ height: 36, flexDirection: "row", alignItems: "center", marginLeft: 14 }}>
            <Icon image={icons.camera} width={25} height={22} />
            <View layout={{ width: 18 }} />
            <Icon image={icons.mic} width={20} height={24} />
          </View>
        )}
      </View>
    </View>
  );
}

/** The conversation: a header, the message list pinned to its newest message, and the composer. */
export function ConversationScreen({ chat, peer }: { chat: ChatController; peer: ConversationPeer }) {
  const anchor = useSyncExternalStore(chat.subscribe, chat.getAnchor);
  const renderers = useMemo(() => chatRenderers(chat, chat.engine.layout), [chat]);
  const box = useRef<ViewRef>(null);
  const keyboard = useKeyboardInset();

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

  const dismiss = useTap(useMemo(() => () => void Keyboard.dismiss().catch(() => {}), []));
  const send = useMemo(() => (text: string) => chat.add(true, text), [chat]);

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.paper }}>
      <Image
        image={wallpaper}
        resizeMode="cover"
        layout={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <Header peer={peer} />
      <View ref={box} layout={{ flex: 1 }} gestureRecognizers={dismiss}>
        <List
          dataSource={chat.source}
          renderers={renderers}
          anchorItem={anchor}
          estimatedItemSize={48}
          contentPadding={LIST_PADDING}
          onScroll={chat.onScroll}
          layout={{ flex: 1 }}
        />
      </View>
      <Composer chatId={peer.id} onSend={send} />
    </View>
  );
}
