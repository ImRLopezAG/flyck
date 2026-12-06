import { createFileRoute } from "nitro-router";
import { Text } from "../../components/Text";
import { Screen } from "../../components/Screen";

// No back button in the bar; the iOS edge swipe and Android Back still go back.
export const Route = createFileRoute("/native-bars/no-back")({
  screen: { title: "No back button", headerBackVisible: false },
  component: () => (
    <Screen>
      <Text>Swipe from the left edge to go back.</Text>
    </Screen>
  ),
});
