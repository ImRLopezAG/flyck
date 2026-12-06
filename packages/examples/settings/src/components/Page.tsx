import type { ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { Form, ScrollView } from "nitro-router/ui";
import { ScrollViewContent, useSafeAreaInsets } from "nitro-ui-renderer";

/** A scrolling settings page that starts below the native navigation bar. */
export function Page({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  // UIKit already insets an iOS scroll view below the navigation bar; Android does not.
  const top = Platform.OS === "ios" ? 0 : insets.top;
  return (
    <ScrollView>
      <ScrollViewContent>
        <Form layout={{ paddingTop: top + 16, minHeight: "100%" }}>{children}</Form>
      </ScrollViewContent>
    </ScrollView>
  );
}
