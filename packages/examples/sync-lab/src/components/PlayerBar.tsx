import { useMemo, useRef } from "react";
import { TapGestureRecognizer, Text, useSafeAreaInsets, View } from "nitro-ui-renderer";

/**
 * One row of the player slot, filling the tab bar's accessory: its text, and an action at the
 * trailing edge. The side padding clears the screen's safe area on top of the usual margin.
 */
export function PlayerBar({
  children,
  action,
  onAction,
}: {
  children: string;
  action?: string;
  onAction?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const handler = useRef(onAction);
  handler.current = onAction;
  const gestures = useMemo(() => {
    const gesture = new TapGestureRecognizer();
    gesture.onTap = () => handler.current?.();
    return [gesture];
  }, []);
  return (
    <View
      layout={{
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingLeft: insets.left + 16,
        paddingRight: insets.right + 16,
      }}
    >
      <Text layout={{ flex: 1 }} numberOfLines={1}>
        {children}
      </Text>
      {action === undefined ? null : (
        <View gestureRecognizers={gestures} layout={{ paddingVertical: 6, paddingHorizontal: 8 }}>
          <Text color={0x2f6fedff}>{action}</Text>
        </View>
      )}
    </View>
  );
}
