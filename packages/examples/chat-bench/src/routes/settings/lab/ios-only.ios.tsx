import { createFileRoute } from "flyck";
import { Text, View } from "nitro-ui-renderer";

// A platform-only file route: the Android bundle keeps the route for typed links, but it throws
// notFound() before loading, so the nearest not-found screen shows instead.
export const Route = createFileRoute("/settings/lab/ios-only")({
  screen: { title: "iOS only" },
  component: () => (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>This route exists on iOS only.</Text>
    </View>
  ),
});
