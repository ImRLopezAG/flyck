import type { ReactNode } from "react";
import { Form, ScrollView } from "nitro-router/ui";
import { ScrollViewContent, useSafeAreaInsets } from "nitro-ui-renderer";

/** A scrolling settings page that starts below the native navigation bar. */
export function Page({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView>
      <ScrollViewContent>
        <Form layout={{ paddingTop: insets.top + 16, minHeight: "100%" }}>{children}</Form>
      </ScrollViewContent>
    </ScrollView>
  );
}
