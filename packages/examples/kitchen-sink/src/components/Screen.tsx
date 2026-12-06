import type { ReactNode } from "react";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";

/** Scrolling screen content that starts below the native navigation bar. */
export function Screen({ children }: { children: ReactNode }) {
  // The navigation bar insets a scroll view's content on both platforms.
  return (
    <ScrollView>
      <ScrollViewContent>
        <View layout={{ paddingTop: 16, paddingBottom: 32, paddingHorizontal: 16, gap: 12 }}>{children}</View>
      </ScrollViewContent>
    </ScrollView>
  );
}
