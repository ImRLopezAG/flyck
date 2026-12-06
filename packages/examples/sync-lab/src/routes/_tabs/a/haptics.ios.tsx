import { createFileRoute } from "nitro-router";
import { Text } from "../../../components/Text";
import { Screen } from "../../../components/Screen";

// iOS only: Android gets a route that shows the not-found screen.
export const Route = createFileRoute("/_tabs/a/haptics")({
  screen: { title: "Haptics" },
  component: () => (
    <Screen>
      <Text>Haptics (iOS only)</Text>
    </Screen>
  ),
});
