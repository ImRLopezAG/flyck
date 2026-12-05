import type { ReactNode } from "react";
import { HStack } from "nitro-router/ui";
import { useSafeAreaInsets, View } from "nitro-ui-renderer";

/**
 * One row of the mini player, filling the tab bar's accessory. The side padding clears the
 * screen's safe area, such as a landscape notch, on top of the usual margin.
 */
export function PlayerBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      layout={{
        flex: 1,
        justifyContent: "center",
        paddingLeft: insets.left + 16,
        paddingRight: insets.right + 16,
      }}
    >
      <HStack spacing={12} layout={{ alignItems: "center" }}>
        {children}
      </HStack>
    </View>
  );
}
