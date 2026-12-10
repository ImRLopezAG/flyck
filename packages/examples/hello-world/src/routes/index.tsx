import { createFileRoute } from "flyck";
import { Text, View } from "nitro-ui-renderer";

export const Route = createFileRoute("/")({
  screen: { title: "hello-world" },
  component: function Home() {
    return (
      <View layout={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 }}>
        <Text fontSize={24}>Welcome to hello-world</Text>
        <Text>Edit src/routes/index.tsx to get started.</Text>
      </View>
    );
  },
});
