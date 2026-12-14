import { Motion, motionPresets } from "flyck/motion";
import { BottomSheet, Icon, ScrollView, useAdaptiveLayout } from "@flyck/ui";
import { usePreventRemove } from "flyck";
import { useAccessibility, useScaledFontSize } from "flyck/kit";
import {
  ScrollViewContent,
  TapGestureRecognizer,
  Text,
  View,
  useKeyboardInset,
  useSafeAreaInsets,
} from "nitro-ui-renderer";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Button } from "./button";
import { useColors } from "./theme";

export type OverlayProps = {
  children: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function useDisclosure({ open, defaultOpen = false, onOpenChange }: OverlayProps) {
  const [internal, setInternal] = useState(defaultOpen);
  const setOpen = useCallback(
    (next: boolean) => {
      if (open === undefined) setInternal(next);
      onOpenChange?.(next);
    },
    [open, onOpenChange],
  );
  return { open: open ?? internal, setOpen };
}

const Disclosure = createContext<ReturnType<typeof useDisclosure> | null>(null);

export function Overlay(props: OverlayProps) {
  const state = useDisclosure(props);
  return <Disclosure.Provider value={state}>{props.children}</Disclosure.Provider>;
}

function useOverlay() {
  const state = useContext(Disclosure);
  if (!state) throw new Error("Place overlay slots inside Dialog or Sheet");
  return state;
}

type ActionProps = ComponentProps<typeof Button>;

export function Trigger({ onPress, ...props }: ActionProps) {
  const { setOpen } = useOverlay();
  return (
    <Button
      {...props}
      onPress={() => {
        onPress?.();
        setOpen(true);
      }}
    />
  );
}

export function Close({ onPress, ...props }: ActionProps) {
  const { setOpen } = useOverlay();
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

export type Side = "top" | "right" | "bottom" | "left";
export type ContentProps = { children: ReactNode; showCloseButton?: boolean };

export function Content({ children, side, showCloseButton = true }: ContentProps & { side?: Side }) {
  const { open, setOpen } = useOverlay();
  const colors = useColors();
  const { screenReader } = useAccessibility();
  const dismiss = useCallback(() => setOpen(false), [setOpen]);
  if (!open && (side === "bottom" || screenReader)) return null;
  const body = (
    <>
      {children}
      {showCloseButton && (
        <View layout={{ position: "absolute", top: 2, right: 2 }}>
          <Close variant="ghost" size="icon" accessibilityLabel="Close">
            <Icon icon="xmark" size={16} color={colors.mutedForeground} />
          </Close>
        </View>
      )}
    </>
  );
  // Only the native modal isolates VoiceOver and TalkBack from the screen behind it.
  return side === "bottom" || screenReader ? (
    <BottomPanel onDismiss={dismiss}>{body}</BottomPanel>
  ) : (
    <ScreenPanel open={open} side={side} onDismiss={dismiss}>
      {body}
    </ScreenPanel>
  );
}

type PanelProps = { children: ReactNode; onDismiss: () => void };

export function BottomPanel({ children, onDismiss }: PanelProps) {
  // A native swipe removes the presentation before notifying React. Remount only
  // if the owner keeps this panel open after the dismissal request.
  // Attach the host to the renderer before Android moves it into a dialog window.
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => setMounted(true), []);
  const [presentation, setPresentation] = useState(0);
  function requestClose() {
    onDismiss();
    setPresentation((value) => value + 1);
  }
  const { width, height } = useAdaptiveLayout();
  const keyboard = useKeyboardInset();
  const colors = useColors();
  return (
    // The native sheet moves to its own window, but Yoga still measures it
    // inside its trigger (sometimes a narrow message bubble).
    <View
      layout={{
        position: "absolute",
        top: 0,
        left: 0,
        width: Math.min(width, 540),
        height: Math.max(1, height - keyboard),
      }}
    >
      <BottomSheet
        key={presentation}
        open={mounted}
        onDismiss={requestClose}
        ios={{ detents: ["medium", "large"] }}
        style={{ background: colors.background }}
      >
        <ScrollView
          layout={{
            flex: 0,
            height: Math.min(320, Math.max(1, (height - keyboard) / 2 - 48)),
            maxHeight: Math.max(1, height - keyboard - 96),
          }}
          contentInsetAdjustmentBehavior="never"
          isNestedScrollingEnabled
          keyboardDismissMode="onDrag"
        >
          <ScrollViewContent layout={{ flexDirection: "column", gap: 16 }}>{children}</ScrollViewContent>
        </ScrollView>
      </BottomSheet>
    </View>
  );
}

const fill = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } as const;

// Mount under the full-screen route, after its other children. The backdrop and panel
// are siblings so an action inside the panel cannot also dismiss via the backdrop.
function Backdrop({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  usePreventRemove(open, onDismiss);
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = onDismiss;
    return [tap];
  }, [onDismiss]);
  return <View layout={fill} gestureRecognizers={gestures} style={{ background: "#00000080" }} />;
}

function ScreenPanel({ children, onDismiss, side, open }: PanelProps & { side?: Side; open: boolean }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const drawer = side === "left" || side === "right";
  const margin = side ? 0 : 16;
  const offset =
    side === "left" ? { x: -24 } : side === "right" ? { x: 24 } : side === "top" ? { y: -24 } : { scale: 0.96 };
  return (
    <Motion.View
      {...motionPresets.fade}
      present={open}
      layout={{
        ...fill,
        flexDirection: "column",
        justifyContent: side ? "flex-start" : "center",
        alignItems: drawer ? (side === "left" ? "flex-start" : "flex-end") : "center",
        paddingTop: insets.top + margin,
        paddingBottom: Math.max(insets.bottom, keyboard) + margin,
        paddingLeft: insets.left + margin,
        paddingRight: insets.right + margin,
      }}
    >
      <Backdrop open={open} onDismiss={onDismiss} />
      <Motion.View
        initial={offset}
        animate={open ? { x: 0, y: 0, scale: 1 } : offset}
        transition={{ duration: 0.14 }}
        layout={{
          width: drawer ? "75%" : "100%",
          maxWidth: drawer ? 384 : side ? "100%" : 512,
          ...(drawer ? { height: "100%" } : {}),
          flexShrink: 1,
          flexDirection: "column",
          borderWidth: 1,
        }}
        style={{
          background: colors.background,
          borderColor: colors.border,
          cornerRadius: side ? 0 : 10,
          boxShadow: [
            { offsetX: 0, offsetY: 10, blurRadius: 15, spreadDistance: -3, color: "#0000001a" },
            { offsetX: 0, offsetY: 4, blurRadius: 6, spreadDistance: -4, color: "#0000001a" },
          ],
        }}
      >
        <ScrollView
          layout={{ flex: drawer ? 1 : 0, flexShrink: 1 }}
          keyboardDismissMode="onDrag"
          contentInsetAdjustmentBehavior="never"
        >
          <ScrollViewContent layout={{ flexDirection: "column", gap: 16, padding: side ? 0 : 24 }}>
            {children}
          </ScrollViewContent>
        </ScrollView>
      </Motion.View>
    </Motion.View>
  );
}

export function Heading({
  children,
  sheet,
  description,
}: {
  children: string;
  sheet?: boolean;
  description?: boolean;
}) {
  const colors = useColors();
  const scale = useScaledFontSize();
  const { expanded } = useAdaptiveLayout();
  return (
    <Text
      iosRenderer="label"
      textAlign={sheet || expanded ? "start" : "center"}
      fontWeight={description ? "regular" : "semibold"}
      fontSize={scale(description ? 14 : sheet ? 16 : 18)}
      lineHeight={scale(description ? 20 : sheet ? 24 : 18)}
      color={description ? colors.mutedForeground : colors.foreground}
    >
      {children}
    </Text>
  );
}
