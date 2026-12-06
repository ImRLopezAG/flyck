import { useMemo, useRef } from "react";
import { useTheme } from "nitro-router";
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
  const { colors } = useTheme();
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
      <Text layout={{ flex: 1 }} numberOfLines={1} color={colors.text}>
        {children}
      </Text>
      {action === undefined ? null : (
        <View gestureRecognizers={gestures} layout={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
          <Text color={colors.primary}>{action}</Text>
        </View>
      )}
    </View>
  );
}
