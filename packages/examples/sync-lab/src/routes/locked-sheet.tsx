import { createFileRoute, useRouter, useSheet } from "nitro-router";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

// A sheet the user cannot swipe away, resting low with the screen below still usable.
export const Route = createFileRoute("/locked-sheet")({
  presentation: "sheet",
  sheet: { detents: [0.3, "large"], dismissible: false, backgroundInteraction: 0.3, grabber: false },
  screen: { title: "Locked" },
  component: function Locked() {
    const { detent } = useSheet();
    const router = useRouter();
    return (
      <Screen>
        <Text>{`locked sheet at ${String(detent)}`}</Text>
        <Button label="Close" onPress={() => router.history.back()} />
      </Screen>
    );
  },
});
