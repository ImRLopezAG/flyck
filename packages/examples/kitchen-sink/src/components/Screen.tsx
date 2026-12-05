import type { ReactNode } from "react";
import { ScrollView, ScrollViewContent, useSafeAreaInsets, View } from "nitro-ui-renderer";

/** Scrolling screen content that starts below the native navigation bar. */
export function Screen({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView>
      <ScrollViewContent>
        <View layout={{ paddingTop: insets.top + 16, paddingBottom: 32, paddingHorizontal: 16, gap: 12 }}>
          {children}
        </View>
      </ScrollViewContent>
    </ScrollView>
  );
}
