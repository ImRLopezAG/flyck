import type { ReactNode } from "react";
import { useSafeAreaInsets, View } from "nitro-ui-renderer";

/** Screen content starts below the native navigation bar, which overlaps it otherwise. */
export function Screen({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return <View layout={{ flex: 1, paddingTop: insets.top + 16, paddingHorizontal: 16 }}>{children}</View>;
}
