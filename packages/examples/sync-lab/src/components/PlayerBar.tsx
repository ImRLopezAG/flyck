import { useMemo, useRef } from "react";
import { useTabAccessoryPlacement, useTheme } from "nitro-router";
import { Button } from "nitro-router/ui";
import { TapGestureRecognizer, Text, useSafeAreaInsets, View } from "nitro-ui-renderer";

/**
 * One row of the player slot, filling the tab bar's accessory: its text, and an action at the
 * trailing edge, which becomes an icon button while the accessory sits inline beside the
 * minimised iOS 26 tab bar. The side padding clears the screen's safe area on top of the usual margin.
 */
export function PlayerBar({
  children,
  action,
  icon = "forward.fill",
  onAction,
}: {
  children: string;
  action?: string;
  /** The SF Symbol the action shows while the accessory sits inline. */
  icon?: string;
  onAction?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const inline = useTabAccessoryPlacement() === "inline";
  const handler = useRef(onAction);
  handler.current = onAction;
  const gestures = useMemo(() => {
    const gesture = new TapGestureRecognizer();
    gesture.onTap = () => handler.current?.();
    return [gesture];
  }, []);
  let control = null;
  if (action !== undefined && inline) {
    control = (
      <Button title={action} icon={icon} iconOnly ios={{ variant: "plain" }} onPress={() => handler.current?.()} />
    );
  } else if (action !== undefined) {
    control = (
      <View gestureRecognizers={gestures} layout={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
        <Text color={colors.primary}>{action}</Text>
      </View>
    );
  }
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
      {control}
    </View>
  );
}
