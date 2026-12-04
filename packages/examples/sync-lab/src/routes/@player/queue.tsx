import { createFileRoute } from "nitro-router";
import { Text, View } from "nitro-ui-renderer";

export const Route = createFileRoute("/@player/queue")({
  screen: { headerShown: false },
  component: () => (
    <View layout={{ flex: 1, padding: 12 }}>
      <Text>Player: queue</Text>
    </View>
  ),
});
