import { createFileRoute } from "nitro-router";
import { Text } from "../../components/Text";
import { Screen } from "../../components/Screen";

// A sheet resting at medium and large: the system's own detents on iOS.
export const Route = createFileRoute("/native-bars/sheet")({
  presentation: "sheet",
  sheet: { detents: ["medium", "large"] },
  screen: { title: "Sheet" },
  component: () => (
    <Screen>
      <Text>Drag up to the large detent.</Text>
    </Screen>
  ),
});
