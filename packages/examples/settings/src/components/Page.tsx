import type { ReactNode } from "react";
import { Form, ScrollView } from "nitro-router/ui";
import { ScrollViewContent } from "nitro-ui-renderer";

/** A scrolling settings page that starts below the native navigation bar. */
export function Page({ children }: { children: ReactNode }) {
  // The navigation bar insets a scroll view's content on both platforms.
  return (
    <ScrollView>
      <ScrollViewContent>
        <Form layout={{ paddingTop: 16, minHeight: "100%" }}>{children}</Form>
      </ScrollViewContent>
    </ScrollView>
  );
}
