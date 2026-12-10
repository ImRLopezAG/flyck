import { createFileRoute } from "flyck";
import { Text, View } from "nitro-ui-renderer";

export const Route = createFileRoute("/")({
  screen: { title: "List bench" },
  component: function Home() {
    return (
      <View layout={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text>{"Open listbenchflyck://bench?scenario=fling&run=1"}</Text>
      </View>
    );
  },
});
