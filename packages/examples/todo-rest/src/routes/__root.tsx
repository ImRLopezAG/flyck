import type { QueryClient } from "@tanstack/query-core";
import { createRootRouteWithContext } from "nitro-router";
import { Text, View } from "nitro-ui-renderer";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  notFoundComponent: () => (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>Nothing here</Text>
    </View>
  ),
});
