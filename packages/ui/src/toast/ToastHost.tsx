import {
  AnimationCurve,
  GestureRecognizerState,
  PanGestureRecognizer,
  TapGestureRecognizer,
  Text,
  View,
  useColorScheme,
  useKeyboardInset,
  useSafeAreaInsets,
  type ViewRef,
} from "nitro-ui-renderer";
import { memo, useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { latestRouter } from "flyck/kit";
import { useOptionalTheme } from "flyck/kit";
import { BUILT_IN_TOAST } from "flyck/kit";
import { Icon } from "../Icon";
import { toastQueue } from "./index";
import type { QueuedToast } from "flyck/kit";
import type { ResolvedToast, ToastPosition } from "flyck/kit";

/** How far a swipe moves a toast before letting go dismisses it, in points. */
const SWIPE_DISTANCE = 40;
const SLIDE_DISTANCE = 24;

/** A colour with its alpha replaced, for the translucent fill that stands in for a blur. */
function translucent(color: ResolvedToast["style"]["backgroundColor"], blur: "regular" | "prominent") {
  if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return color;
  return `${color}${blur === "prominent" ? "f0" : "d9"}`;
}

/** Fades a toast in while it slides from its edge to its place. */
export function slideToastIn(view: ViewRef, position: ToastPosition): void {
  const from = position === "bottom" ? SLIDE_DISTANCE : position === "top" ? -SLIDE_DISTANCE : 0;
  view.opacity = 0;
  view.setTranslation(0, from, 0);
  // The animator does nothing until it is started.
  view
    .animate(0.25, AnimationCurve.EaseOut, () => {
      view.opacity = 1;
      view.setTranslation(0, 0, 0);
    })
    .startAnimation();
}

/**
 * iOS's own look for a toast that keeps the built-in style: a capsule of the system's material, with
 * label-coloured text and the action in the app's tint, light or dark as the app shows. Android's
 * built-in toast is Material's Snackbar, drawn natively.
 */
function useNativeLook(style: ResolvedToast["style"]): ResolvedToast["style"] {
  const scheme = useColorScheme();
  const primary = useOptionalTheme()?.colors.primary;
  if (Platform.OS !== "ios") return style;
  const builtIn = BUILT_IN_TOAST.style as ResolvedToast["style"];
  const dark = scheme === "dark";
  const keep = <K extends keyof ResolvedToast["style"]>(key: K, native: ResolvedToast["style"][K]) =>
    style[key] === builtIn[key] ? native : style[key];
  return {
    ...style,
    backgroundColor: keep("backgroundColor", dark ? "#2C2C2E" : "#FFFFFF"),
    textColor: keep("textColor", dark ? "#FFFFFF" : "#000000"),
    actionColor: keep("actionColor", primary ?? (dark ? "#0A84FF" : "#007AFF")),
    borderRadius: keep("borderRadius", 999),
    blur: style.blur ?? (style.backgroundColor === builtIn.backgroundColor ? "regular" : undefined),
    shadow: style.shadow ?? style.backgroundColor === builtIn.backgroundColor,
  };
}

// Memoized: its stack re-renders for every toast at any position and on each keyboard or inset
// change, and an entry never changes once queued.
const ToastCard = memo(function ToastCard({
  entry,
  reduceMotion,
}: {
  entry: QueuedToast;
  reduceMotion: boolean;
}): ReactNode {
  const { id, toast, router } = entry;
  // Stable, so the action button's tap recogniser is made once.
  const dismiss = useCallback(() => toastQueue.dismiss(id), [id]);
  const latest = useRef(toast);
  latest.current = toast;
  const gestures = useMemo(() => {
    const recognizers: (TapGestureRecognizer | PanGestureRecognizer)[] = [];
    const tap = new TapGestureRecognizer();
    tap.onTap = () => {
      const { href, onPress } = latest.current;
      if (href === undefined && onPress === undefined) return;
      toastQueue.dismiss(id);
      if (onPress !== undefined) onPress();
      // The window the toast was raised from navigates, not the newest one.
      else void (router ?? latestRouter())?.navigate({ href } as never);
    };
    recognizers.push(tap);
    if (latest.current.swipeToDismiss) {
      const pan = new PanGestureRecognizer();
      pan.onPan = (recognizer, view) => {
        const moved = recognizer.translation(view);
        if (recognizer.state === GestureRecognizerState.Ended) {
          const away = toast.position === "bottom" ? moved.y : -moved.y;
          if (away > SWIPE_DISTANCE || Math.abs(moved.x) > SWIPE_DISTANCE * 2) toastQueue.dismiss(id);
        }
      };
      recognizers.push(pan);
    }
    return recognizers;
  }, [id, router, toast.position]);

  // Slides in from its edge; with reduced motion it appears in place.
  const slid = useRef(false);
  const slideIn = (view: ViewRef | null) => {
    if (view === null || slid.current || reduceMotion) return;
    slid.current = true;
    slideToastIn(view, toast.position);
  };

  const style = useNativeLook(toast.style);
  const width = toast.width === "fill" ? undefined : typeof toast.width === "number" ? toast.width : undefined;
  const card = {
    layout: {
      alignSelf: toast.width === "fill" ? ("stretch" as const) : ("center" as const),
      ...(width === undefined ? {} : { width }),
      maxWidth: toast.maxWidth,
      marginHorizontal: 16,
      ...(toast.render === undefined
        ? {
            flexDirection: "row" as const,
            alignItems: "center" as const,
            gap: 10,
            paddingHorizontal: 16,
            paddingVertical: 12,
          }
        : {}),
      ...(style.borderColor === undefined ? {} : { borderWidth: 1 }),
    },
    style: {
      background: style.blur === undefined ? style.backgroundColor : translucent(style.backgroundColor, style.blur),
      cornerRadius: style.borderRadius,
      ...(style.borderColor === undefined ? {} : { borderColor: style.borderColor }),
      ...(style.shadow === true ? { boxShadow: [{ color: "#00000040", offsetX: 0, offsetY: 4, blurRadius: 12 }] } : {}),
    },
  };
  if (toast.render !== undefined) {
    const Render = toast.render;
    return (
      <View ref={slideIn as never} gestureRecognizers={gestures} {...card}>
        <Render {...toast.props} dismiss={dismiss} />
      </View>
    );
  }
  return (
    <View ref={slideIn as never} gestureRecognizers={gestures} {...card}>
      {toast.icon === undefined ? null : <Icon icon={toast.icon} size={22} color={style.textColor} />}
      <View layout={{ flexDirection: "column", flexShrink: 1, flexGrow: toast.width === "fill" ? 1 : 0 }}>
        {toast.title === undefined ? null : (
          <Text fontSize={15} fontWeight="semibold" color={style.textColor} iosRenderer="label">
            {toast.title}
          </Text>
        )}
        {toast.description === undefined ? null : (
          <Text fontSize={13} color={style.textColor} iosRenderer="label">
            {toast.description}
          </Text>
        )}
      </View>
      {toast.action === undefined ? null : (
        <ToastActionButton toast={toast} color={style.actionColor} dismiss={dismiss} />
      )}
    </View>
  );
});

function ToastActionButton({
  toast,
  color,
  dismiss,
}: {
  toast: ResolvedToast;
  color: ResolvedToast["style"]["actionColor"];
  dismiss: () => void;
}): ReactNode {
  const latest = useRef(toast.action);
  latest.current = toast.action;
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = () => {
      latest.current?.onPress();
      dismiss();
    };
    return [tap];
  }, [dismiss]);
  return (
    <View gestureRecognizers={gestures} layout={{ paddingHorizontal: 6, paddingVertical: 4 }}>
      <Text fontSize={15} fontWeight="semibold" color={color} numberOfLines={1} iosRenderer="core-text">
        {toast.action!.label}
      </Text>
    </View>
  );
}

export interface ToastStackProps {
  /** How far the app's own bars reach from the bottom edge now, which bottom toasts stay above. */
  bottomObstruction?: () => number;
  position: ToastPosition;
  /** The overlay fills the screen (iOS), so the stack places itself; otherwise its window is placed natively. */
  fillsScreen: boolean;
  reduceMotion: boolean;
  /**
   * The window's router: the stack shows only the toasts raised from it, and those raised outside
   * any router. Without it the stack shows every toast.
   */
  router?: unknown;
  /** Reports the stack's height, which an overlay window that does not fill the screen takes. */
  onHeight?: (height: number) => void;
}

/** The toasts at one position, newest nearest the edge they come from. */
export function ToastStack({
  position,
  fillsScreen,
  reduceMotion,
  onHeight,
  bottomObstruction,
  router,
}: ToastStackProps): ReactNode {
  const visible = useSyncExternalStore(toastQueue.subscribe, toastQueue.visible, toastQueue.visible);
  const entries = visible.filter(
    (entry) =>
      entry.toast.position === position &&
      (router === undefined || entry.router === undefined || entry.router === router),
  );
  const insets = useSafeAreaInsets();
  // Above the keyboard while it is up.
  const keyboard = useKeyboardInset();
  const stack = useRef<ViewRef | null>(null);
  const offset = entries[0]?.toast.offset ?? 8;

  useEffect(() => {
    if (onHeight === undefined) return;
    // After Nitro UI lays the committed tree out.
    const timer = setTimeout(() => onHeight(stack.current?.getFrame().height ?? 0), 0);
    return () => clearTimeout(timer);
  });

  const placement = !fillsScreen
    ? { top: 0 }
    : position === "top"
      ? { top: insets.top + offset }
      : position === "bottom"
        ? { bottom: Math.max(insets.bottom, keyboard, bottomObstruction?.() ?? 0) + offset }
        : { top: 0, bottom: 0, justifyContent: "center" as const };
  const ordered = position === "bottom" ? [...entries].reverse() : entries;
  return (
    <View
      ref={stack as never}
      layout={{
        position: "absolute",
        left: 0,
        right: 0,
        flexDirection: "column",
        gap: 8,
        ...(fillsScreen ? {} : { paddingVertical: offset }),
        ...placement,
      }}
    >
      {ordered.map((entry) => (
        <ToastCard key={entry.id} entry={entry} reduceMotion={reduceMotion} />
      ))}
    </View>
  );
}
