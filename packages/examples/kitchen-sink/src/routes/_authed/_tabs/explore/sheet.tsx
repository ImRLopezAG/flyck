import { createFileRoute, useRouter, useSheet } from "nitro-router";
import { Button, HStack, VStack } from "nitro-router/ui";
import { Text } from "../../../../components/Text";
import { Screen } from "../../../../components/Screen";

// A route presented as a sheet. Its detent can be read and set from inside.
export const Route = createFileRoute("/_authed/_tabs/explore/sheet")({
  presentation: "sheet",
  sheet: { detents: ["medium", "large"], grabber: true, cornerRadius: 24 },
  screen: { title: "Sheet" },
  component: function Sheet() {
    const { detent, setDetent } = useSheet();
    const router = useRouter();
    return (
      <Screen>
        <VStack spacing={12}>
          <Text>{`Showing at ${String(detent)}. Drag the grabber, or pick a size.`}</Text>
          <HStack spacing={8}>
            <Button title="Medium" onPress={() => setDetent("medium")} />
            <Button title="Large" onPress={() => setDetent("large")} />
          </HStack>
          <Button title="Done" ios={{ variant: "prominent" }} onPress={() => router.history.back()} />
        </VStack>
      </Screen>
    );
  },
});
