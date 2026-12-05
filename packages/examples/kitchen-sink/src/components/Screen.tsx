import type { ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { ScrollView, ScrollViewContent, useSafeAreaInsets, View } from "nitro-ui-renderer";

/** Scrolling screen content that starts below the native navigation bar. */
export function Screen({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  // UIKit already insets an iOS scroll view below the navigation bar; Android does not.
  const top = Platform.OS === "ios" ? 0 : insets.top;
  return (
    <ScrollView>
      <ScrollViewContent>
        <View layout={{ paddingTop: top + 16, paddingBottom: 32, paddingHorizontal: 16, gap: 12 }}>{children}</View>
      </ScrollViewContent>
    </ScrollView>
  );
}
