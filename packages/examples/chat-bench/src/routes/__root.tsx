import type { QueryClient } from "@tanstack/query-core";
import { createRootRouteWithContext, Link, Outlet } from "flyck";
import { Text, View } from "nitro-ui-renderer";
import { auth } from "../app/session";
import { persistedStateLoaded } from "../app/persist";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // The session reaches every route as `context.auth`; sign-out resets the stacks to sign-in.
  auth,
  // The chats' flags, settings and profile come back from the database before the first screen.
  beforeLoad: () => persistedStateLoaded,
  component: () => <Outlet />,
  notFoundComponent: () => (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
      <Text fontSize={20}>No such conversation</Text>
      <Link to="/">
        <Text color={0x007affff}>Back to the chats</Text>
      </Link>
    </View>
  ),
});
