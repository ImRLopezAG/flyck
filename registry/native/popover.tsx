import { ScrollView, useAdaptiveLayout } from "@flyck/ui";
import { usePreventRemove } from "flyck";
import { useAccessibility, useScaledFontSize } from "flyck/kit";
import { Motion, motionPresets } from "flyck/motion";
import {
  GestureRecognizerState,
  LongPressGestureRecognizer,
  ScrollViewContent,
  TapGestureRecognizer,
  Text,
  View,
  useKeyboardInset,
  useSafeAreaInsets,
  type ViewRef,
} from "nitro-ui-renderer";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button, type ButtonProps } from "./button";
import { Stack } from "./layout";
import { BottomPanel, useDisclosure, type OverlayProps } from "./overlay";
import { useColors } from "./theme";

const State = createContext<(ReturnType<typeof useDisclosure> & { anchor: RefObject<ViewRef | null> }) | null>(null);
function usePopover() {
  const state = useContext(State);
  if (!state) throw new Error("Place floating slots inside Popover, HoverCard or Tooltip");
  return state;
}

// Place Content last under the full-window route. Trigger may be nested in its layout.
export function Popover(props: OverlayProps) {
  const state = useDisclosure(props);
  const anchor = useRef<ViewRef>(null);
  return <State.Provider value={{ ...state, anchor }}>{props.children}</State.Provider>;
}

export function PopoverTrigger({ longPress, onPress, ...props }: ButtonProps & { longPress?: boolean }) {
  const { anchor, setOpen } = usePopover();
  const gestures = useMemo(() => {
    if (!longPress || props.disabled || props.loading) return [];
    const hold = new LongPressGestureRecognizer();
    hold.onLongPress = (gesture) => {
      if (gesture.state === GestureRecognizerState.Began) setOpen(true);
    };
    return [hold];
  }, [longPress, props.disabled, props.loading, setOpen]);
  return (
    <View ref={anchor} gestureRecognizers={gestures} layout={{ alignSelf: "flex-start" }}>
      <Button
        {...props}
        onPress={() => {
          onPress?.();
          setOpen(true);
        }}
      />
    </View>
  );
}

export function PopoverClose({ onPress, ...props }: ButtonProps) {
  const { setOpen } = usePopover();
  return (
    <Button
      {...props}
      onPress={() => {
        setOpen(false);
        onPress?.();
      }}
    />
  );
}

type Frame = ReturnType<ViewRef["getFrameInWindow"]>;
type Insets = ReturnType<typeof useSafeAreaInsets>;
export function popoverPosition(frame: Frame, root: Frame, insets: Insets, keyboard: number, preferredWidth: number) {
  const x = frame.x - root.x;
  const y = frame.y - root.y;
  const start = insets.left + 8;
  const end = root.width - insets.right - 8;
  const width = Math.max(1, Math.min(preferredWidth, end - start));
  const left = Math.max(start, Math.min(end - width, x + (frame.width - width) / 2));
  const top = insets.top + 8;
  const bottom = root.height - Math.max(insets.bottom, keyboard) - 8;
  const below = Math.max(top, y + frame.height + 6);
  const above = Math.min(bottom, y - 6);
  return bottom - below >= above - top
    ? { left, width, top: below, maxHeight: Math.max(1, bottom - below) }
    : { left, width, bottom: root.height - above, maxHeight: Math.max(1, above - top) };
}

type ContentProps = { children: ReactNode; width?: number; hint?: boolean };

export function PopoverContent({ children, width = 288, hint = false }: ContentProps) {
  const { open, setOpen } = usePopover();
  const { screenReader } = useAccessibility();
  const colors = useColors();
  const scale = useScaledFontSize();
  if (!open) return null;
  const body =
    typeof children === "string" ? (
      <Text
        iosRenderer="label"
        color={hint && !screenReader ? colors.primaryForeground : colors.popoverForeground}
        fontSize={scale(hint ? 12 : 14)}
      >
        {children}
      </Text>
    ) : (
      children
    );
  if (screenReader)
    return (
      <BottomPanel onDismiss={() => setOpen(false)}>
        <Stack layout={{ padding: 16 }}>
          {body}
          <PopoverClose variant="outline">Close</PopoverClose>
        </Stack>
      </BottomPanel>
    );
  return (
    <FloatingPanel width={width} hint={hint}>
      {body}
    </FloatingPanel>
  );
}

const fill = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;
function FloatingPanel({ children, width, hint }: ContentProps & { width: number }) {
  const { anchor, setOpen } = usePopover();
  const { width: viewport, height } = useAdaptiveLayout();
  const keyboard = useKeyboardInset();
  const insets = useSafeAreaInsets();
  const root = useRef<ViewRef>(null);
  const colors = useColors();
  const [position, place] = useState<ReturnType<typeof popoverPosition>>();
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = () => setOpen(false);
    return [tap];
  }, [setOpen]);
  usePreventRemove(true, () => setOpen(false));
  const { top, left, right, bottom } = insets;
  useEffect(() => {
    // Wait for native layout after mount, rotation or a keyboard change.
    const timer = setTimeout(() => {
      if (root.current && anchor.current)
        place(
          popoverPosition(
            anchor.current.getFrameInWindow(),
            root.current.getFrameInWindow(),
            { top, left, right, bottom },
            keyboard,
            width,
          ),
        );
      else setOpen(false);
    }, 16);
    return () => clearTimeout(timer);
  }, [anchor, width, viewport, height, keyboard, top, left, right, bottom, setOpen]);
  return (
    <View ref={root} layout={fill}>
      <View layout={fill} gestureRecognizers={gestures} />
      {position && (
        <Motion.View
          {...motionPresets.fade}
          layout={{ position: "absolute", ...position, borderWidth: hint ? 0 : 1 }}
          style={{
            background: hint ? colors.primary : colors.popover,
            borderColor: colors.border,
            cornerRadius: 8,
            boxShadow: [{ offsetX: 0, offsetY: 4, blurRadius: 8, color: "#0000001a" }],
          }}
        >
          <ScrollView
            layout={{ flex: 0, flexShrink: 1, maxHeight: position.maxHeight }}
            contentInsetAdjustmentBehavior="never"
          >
            <ScrollViewContent
              layout={{
                flexDirection: "column",
                gap: 8,
                paddingHorizontal: hint ? 12 : 16,
                paddingVertical: hint ? 6 : 16,
              }}
            >
              {children}
            </ScrollViewContent>
          </ScrollView>
        </Motion.View>
      )}
    </View>
  );
}
