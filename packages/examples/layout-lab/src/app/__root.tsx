import { createRootRoute, Link, Outlet } from "nitro-router";
import { Text, View } from "nitro-ui-renderer";

export const Route = createRootRoute({
  component: () => <Outlet />,
  notFoundComponent: () => (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
      <Text fontSize={20}>Nothing here</Text>
      <Text>This screen doesn't exist on this device.</Text>
      <Link to="/">
        <Text>Back home</Text>
      </Link>
    </View>
  ),
});
