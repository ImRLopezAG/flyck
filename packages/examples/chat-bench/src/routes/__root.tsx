import { createRootRoute, Link, Outlet } from "flyck";
import { Text, View } from "nitro-ui-renderer";
import { auth } from "../app/session";

export const Route = createRootRoute({
  // The session reaches every route as `context.auth`; sign-out resets the stacks to sign-in.
  auth,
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
