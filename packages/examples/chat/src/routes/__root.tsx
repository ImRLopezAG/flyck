import type { QueryClient } from "@tanstack/query-core";
import { createRootRouteWithContext } from "nitro-router";
import { View } from "nitro-ui-renderer";
import { Text } from "../Text";
import { auth } from "../auth";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // The session reaches every route as `context.auth`; sign-out resets the stacks to login.
  auth,
  // Outside a chat, every notification that arrives in the foreground shows a banner.
  notification: { foreground: () => "banner" },
  toast: ({ theme }) => ({
    maxVisible: 2,
    style: { backgroundColor: theme?.colorScheme === "dark" ? "#2c2c2e" : "#323232" },
  }),
  notFoundComponent: () => (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>Nothing here</Text>
    </View>
  ),
});
