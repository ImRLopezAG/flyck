import { createFileRoute, useRouter } from "nitro-router";
import { Text } from "../../components/Text";
import { Screen } from "../../components/Screen";

// A sheet resting at medium and large: the system's own detents on iOS.
export const Route = createFileRoute("/native-bars/sheet")({
  presentation: "sheet",
  sheet: { detents: ["medium", "large"] },
  component: function Sheet() {
    const router = useRouter();
    Route.useScreenOptions({
      title: "Sheet",
      headerRightItems: [{ title: "Done", style: "prominent", onPress: () => router.history.back() }],
    });
    return (
      <Screen>
        <Text>Drag up to the large detent.</Text>
      </Screen>
    );
  },
});
