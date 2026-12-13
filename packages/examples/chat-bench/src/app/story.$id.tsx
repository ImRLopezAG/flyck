import { useT } from "@flyck/i18n";
import { createFileRoute, notFound, useRouter } from "flyck";
import { Icon, toast } from "@flyck/ui";
import {
  AnimationCurve,
  GestureRecognizerState,
  Image,
  LongPressGestureRecognizer,
  PanGestureRecognizer,
  Text,
  View,
  useSafeAreaInsets,
  type Animator,
  type ViewRef,
} from "nitro-ui-renderer";
import { useEffect, useMemo, useRef, useState } from "react";
import { ME } from "../lib/directory";
import { signedIn } from "./modules/helpers/guard";
import { useAgo } from "./modules/hooks/time";
import { Avatar, MyAvatar, Pressable } from "../components/ui";
import { findChat } from "../lib/store";
import { markSeen, statusOf, statusPeople, toggleLike, updatesStore, useUpdates } from "./modules/store/updates";
import { storyPlayer, STORY_MS, type StoryControls } from "./story.$id/modules/store/story-player";

const WHITE = 0xffffffff;
const DIM = 0xffffffb3;
const REACTIONS = ["😂", "😮", "😍"] as const;

interface Playback {
  index: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  startedAt: number;
  /** Milliseconds left on the picture showing. */
  left: number;
  paused: boolean;
  animator: Animator | undefined;
}

// A person's status, full screen: one picture after another, each for five seconds. Tap the left
// third to go back and the rest to go on, hold to pause, swipe down to close.
export const Route = createFileRoute("/story/$id")({
  middleware: [signedIn],
  beforeLoad: ({ params }) => {
    if (statusOf(params.id) === undefined) throw notFound();
  },
  presentation: "fullScreen",
  screen: () => ({ headerShown: false }),
  component: function Story() {
    const { id } = Route.useParams();
    const status = statusOf(id)!;
    const router = useRouter();
    const t = useT();
    const ago = useAgo();
    const insets = useSafeAreaInsets();
    const items = status.items;
    // Opens on the first story not yet watched, as messengers do.
    const [index, setIndex] = useState(() => {
      const seen = updatesStore.state.seen;
      const first = items.findIndex((item) => !seen[item.id]);
      return first === -1 ? 0 : first;
    });
    const item = items[index]!;
    const liked = useUpdates((state) => state.liked[item.id] === true);
    const person = id === "me" ? undefined : statusPeople.get(id);
    const name = person?.name ?? t("My status");

    const close = () => {
      if (router.history.canGoBack()) router.history.back();
      else void router.navigate({ to: "/updates" });
    };

    // The bars and their timer live outside React: the fill slides natively, and only a change of
    // picture re-renders.
    const tracks = useRef<(ViewRef | null)[]>([]);
    const fills = useRef<(ViewRef | null)[]>([]);
    const content = useRef<ViewRef>(null);
    const playback = useRef<Playback>({
      index,
      timer: undefined,
      startedAt: 0,
      left: STORY_MS,
      paused: false,
      animator: undefined,
    });

    const controls = useMemo<StoryControls>(() => {
      const width = (bar: number) => tracks.current[bar]?.getFrame().width ?? 0;
      const place = (bar: number, filled: boolean) =>
        fills.current[bar]?.setTranslation(filled ? 0 : -width(bar), 0, 0);
      const stop = () => {
        const state = playback.current;
        if (state.timer !== undefined) clearTimeout(state.timer);
        state.timer = undefined;
        state.animator?.stopAnimation(true);
        state.animator = undefined;
      };
      const run = (ms: number) => {
        const state = playback.current;
        const fill = fills.current[state.index];
        state.left = ms;
        state.startedAt = Date.now();
        state.paused = false;
        if (fill != null) {
          state.animator = fill.animate(ms / 1000, AnimationCurve.Linear, () => fill.setTranslation(0, 0, 0));
          state.animator.startAnimation();
        }
        state.timer = setTimeout(() => controls.next(), ms);
      };
      const show = (next: number) => {
        stop();
        const state = playback.current;
        state.index = next;
        items.forEach((_, bar) => place(bar, bar < next));
        setIndex(next);
        markSeen(items[next]!.id);
        run(STORY_MS);
      };
      return {
        index: () => playback.current.index,
        next: () => {
          const next = playback.current.index + 1;
          if (next < items.length) show(next);
          else {
            stop();
            close();
          }
        },
        previous: () => show(Math.max(0, playback.current.index - 1)),
        pause: () => {
          const state = playback.current;
          if (state.paused || state.timer === undefined) return;
          clearTimeout(state.timer);
          state.timer = undefined;
          state.animator?.pauseAnimation();
          state.left = Math.max(0, state.left - (Date.now() - state.startedAt));
          state.paused = true;
        },
        resume: () => {
          const state = playback.current;
          if (!state.paused) return;
          state.paused = false;
          state.startedAt = Date.now();
          state.animator?.startAnimation();
          state.timer = setTimeout(() => controls.next(), state.left);
        },
        paused: () => playback.current.paused,
        start: () => show(playback.current.index),
        stop,
      };
      // oxlint-disable-next-line react-hooks/exhaustive-deps -- one player per opened status
    }, [id]);

    useEffect(() => {
      storyPlayer.current = controls;
      // The bars have their widths once the first layout is done.
      let tries = 0;
      const begin = () => {
        if ((tracks.current[0]?.getFrame().width ?? 0) > 0 || tries++ > 10) controls.start();
        else setTimeout(begin, 16);
      };
      begin();
      return () => {
        controls.stop();
        if (storyPlayer.current === controls) storyPlayer.current = undefined;
      };
    }, [controls]);

    // Hold to pause; drag down to close, the picture following the finger.
    const gestures = useMemo(() => {
      const hold = new LongPressGestureRecognizer();
      hold.minimumPressDuration = 0.25;
      hold.allowableMovement = 30;
      hold.onLongPress = (recognizer) => {
        if (recognizer.state === GestureRecognizerState.Began) controls.pause();
        else if (
          recognizer.state === GestureRecognizerState.Ended ||
          recognizer.state === GestureRecognizerState.Cancelled
        )
          controls.resume();
      };
      const pan = new PanGestureRecognizer();
      pan.onPan = (recognizer, view) => {
        const moved = recognizer.translation(view);
        const down = Math.max(0, moved.y);
        if (recognizer.state === GestureRecognizerState.Began) controls.pause();
        if (recognizer.state === GestureRecognizerState.Changed) content.current?.setTranslation(0, down, 0);
        if (
          recognizer.state === GestureRecognizerState.Ended ||
          recognizer.state === GestureRecognizerState.Cancelled
        ) {
          if (down > 120) close();
          else {
            const target = content.current;
            target?.animate(0.2, AnimationCurve.EaseOut, () => target.setTranslation(0, 0, 0)).startAnimation();
            controls.resume();
          }
        }
      };
      return [hold, pan];
      // oxlint-disable-next-line react-hooks/exhaustive-deps -- the player is stable for this status
    }, [controls]);

    const chatId = findChat(id) === undefined ? undefined : id;
    const reply = () => {
      if (chatId === undefined) return void toast({ title: t("Replies to your own status open in Chats") });
      void router.navigate({ to: "/chats/$chatId", params: { chatId } });
    };

    return (
      <View className="flex-1 bg-black" gestureRecognizers={gestures}>
        <View ref={content} layout={{ flex: 1 }}>
          <Image image={item.photo} resizeMode="cover" className="absolute inset-0" />
          {/* Tap zones: the left third goes back, the rest goes on. */}
          <View layout={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, flexDirection: "row" }}>
            <Pressable onPress={() => controls.previous()} layout={{ flex: 1 }} />
            <Pressable onPress={() => controls.next()} layout={{ flex: 2 }} />
          </View>

          <View
            layout={{ paddingTop: insets.top + 6, paddingBottom: 8, paddingHorizontal: 8, gap: 10 }}
            style={{ background: 0x00000040 }}
          >
            <View layout={{ flexDirection: "row", gap: 4, paddingHorizontal: 4 }}>
              {items.map((entry, bar) => (
                <View
                  key={entry.id}
                  ref={(view) => void (tracks.current[bar] = view)}
                  layout={{ flex: 1, height: 2.5, overflow: "hidden" }}
                  style={{ background: 0xffffff59, cornerRadius: 1.25 }}
                >
                  <View
                    ref={(view) => void (fills.current[bar] = view)}
                    layout={{ position: "absolute", left: 0, top: 0, bottom: 0, right: 0 }}
                    style={{ background: WHITE, translateX: bar < index ? 0 : -1000 }}
                  />
                </View>
              ))}
            </View>
            <View layout={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pressable
                onPress={close}
                layout={{ width: 32, height: 36, alignItems: "center", justifyContent: "center" }}
              >
                <Icon
                  icon={{ ios: "chevron.left", android: "ic_chevron_left" }}
                  size={22}
                  color={WHITE}
                  accessibilityLabel={t("Close")}
                />
              </Pressable>
              {person === undefined ? <MyAvatar size={36} /> : <Avatar image={person.avatar} size={36} />}
              <View layout={{ flex: 1, gap: 1 }}>
                <Text fontSize={16} fontWeight="semibold" color={WHITE} numberOfLines={1} iosRenderer="core-text">
                  {name}
                </Text>
                <Text fontSize={13} color={DIM} numberOfLines={1} iosRenderer="core-text">
                  {ago(item.minutesAgo)}
                </Text>
              </View>
              <Pressable
                onPress={() => void toast({ title: id === "me" ? ME.name : name })}
                layout={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
              >
                <Icon
                  icon={{ ios: "ellipsis", android: "more_vert" }}
                  size={20}
                  color={WHITE}
                  accessibilityLabel={t("More")}
                />
              </Pressable>
            </View>
          </View>

          <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            {item.location === undefined ? null : (
              <View
                layout={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                }}
                style={{ background: WHITE, cornerRadius: 10, rotate: -4 }}
              >
                <Icon icon={{ ios: "mappin.circle.fill", android: "ic_location_on" }} size={16} color={0x7b4ce0ff} />
                <Text fontSize={15} fontWeight="bold" color={0x7b4ce0ff} numberOfLines={1} iosRenderer="core-text">
                  {item.location.toUpperCase()}
                </Text>
              </View>
            )}
          </View>

          {item.caption === undefined ? null : (
            <View layout={{ paddingHorizontal: 20, paddingBottom: 14, alignItems: "center" }}>
              <View
                layout={{ paddingHorizontal: 12, paddingVertical: 6 }}
                style={{ background: 0x00000066, cornerRadius: 8 }}
              >
                <Text fontSize={16} color={WHITE} numberOfLines={3} iosRenderer="label">
                  {item.caption}
                </Text>
              </View>
            </View>
          )}

          <View
            layout={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 12,
              paddingBottom: insets.bottom + 8,
            }}
          >
            <Pressable
              onPress={reply}
              layout={{
                flex: 1,
                height: 44,
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: 16,
                paddingRight: 6,
                borderWidth: 1,
              }}
              style={{ background: 0x00000040, borderColor: 0xffffff80, cornerRadius: 22 }}
            >
              <Text layout={{ flex: 1 }} fontSize={16} color={DIM} numberOfLines={1} iosRenderer="core-text">
                {t("Reply")}
              </Text>
              {REACTIONS.map((emoji) => (
                <Pressable
                  key={emoji}
                  onPress={() => toast.success({ title: t("Reacted {emoji}", { emoji }) })}
                  layout={{ height: 34, paddingHorizontal: 3, alignItems: "center", justifyContent: "center" }}
                >
                  <Text fontSize={22} iosRenderer="label">
                    {emoji}
                  </Text>
                </Pressable>
              ))}
            </Pressable>
            <Pressable
              onPress={() => toast.success({ title: t("Reposted to your status") })}
              layout={{ width: 40, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Icon
                icon={{ ios: "arrow.2.squarepath", android: "ic_repeat" }}
                size={24}
                color={WHITE}
                accessibilityLabel={t("Repost")}
              />
            </Pressable>
            <Pressable
              onPress={() => toggleLike(item.id)}
              layout={{ width: 40, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Icon
                icon={liked ? { ios: "heart.fill", android: "favorite" } : { ios: "heart", android: "favorite" }}
                size={26}
                color={liked ? 0xff3b5cff : WHITE}
                accessibilityLabel={liked ? t("Unlike") : t("Like")}
              />
            </Pressable>
          </View>
        </View>
      </View>
    );
  },
});
