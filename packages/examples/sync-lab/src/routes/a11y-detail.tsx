import { createFileRoute } from "nitro-router";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";

// A pushed screen: the screen reader moves to its header and reads "Accessibility detail".
export const Route = createFileRoute("/a11y-detail")({
  screen: { title: "Accessibility detail" },
  component: function A11yDetail() {
    return (
      <Screen>
        <Text>Focus lands on the header of this screen.</Text>
      </Screen>
    );
  },
});
