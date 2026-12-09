import { createRootRoute, Link, Outlet } from "flyck";
import { Text, View } from "nitro-ui-renderer";

export const Route = createRootRoute({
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
