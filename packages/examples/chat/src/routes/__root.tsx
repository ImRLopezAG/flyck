import type { QueryClient } from "@tanstack/query-core";
import { createRootRouteWithContext } from "nitro-router";
import { Text, View } from "nitro-ui-renderer";
import { auth } from "../auth";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // The session reaches every route as `context.auth`; sign-out resets the stacks to login.
  auth,
  // Outside a chat, every notification that arrives in the foreground shows a banner.
  notification: { foreground: () => "banner" },
  // Toasts keep the platform look: the system material on iOS, an inverse surface on Android.
  toast: { maxVisible: 2 },
  notFoundComponent: () => (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>Nothing here</Text>
    </View>
  ),
});
