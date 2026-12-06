import { createFileRoute } from "nitro-router";
import { Text, View } from "nitro-ui-renderer";

// An iOS-only route: on Android the same URL shows the not-found screen.
export const Route = createFileRoute("/about")({
  screen: { title: "About" },
  component: () => (
    <View layout={{ flex: 1, padding: 24 }}>
      <Text>This route file is about.ios.tsx.</Text>
    </View>
  ),
});
