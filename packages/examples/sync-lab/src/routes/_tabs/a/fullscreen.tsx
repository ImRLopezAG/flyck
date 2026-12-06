import { createFileRoute } from "nitro-router";
import { Text } from "../../../components/Text";
import { Screen } from "../../../components/Screen";

// A screen that takes the whole height: the tab bar hides while it shows, and the player above
// the tab bar hides with it.
export const Route = createFileRoute("/_tabs/a/fullscreen")({
  screen: { title: "Full screen", tabBarHidden: true },
  component: () => (
    <Screen>
      <Text>No tab bar and no player here.</Text>
    </Screen>
  ),
});
