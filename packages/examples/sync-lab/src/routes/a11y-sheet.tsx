import { createFileRoute } from "nitro-router";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";

// A sheet with its own announcement and focus on its first element; with reduced motion it fades in.
export const Route = createFileRoute("/a11y-sheet")({
  presentation: "sheet",
  screen: { title: "Accessibility sheet" },
  a11y: { announce: "Sheet opened", focus: "firstElement" },
  component: function A11ySheet() {
    return (
      <Screen>
        <Text>This sheet announces itself.</Text>
      </Screen>
    );
  },
});
