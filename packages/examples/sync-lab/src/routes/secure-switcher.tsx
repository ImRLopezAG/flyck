import { useState } from "react";
import { createFileRoute } from "nitro-router";
import { BottomSheet, Button, VStack } from "nitro-router/ui";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";

// Can be captured, but is hidden in the app switcher, including a sheet open over it.
export const Route = createFileRoute("/secure-switcher")({
  screen: { title: "Switcher only" },
  secure: { switcher: "blur" },
  component: function SecureSwitcher() {
    const [sheet, setSheet] = useState(false);
    return (
      <Screen>
        <VStack spacing={8}>
          <Text>Screenshots work here; the app switcher hides it.</Text>
          <Button title="Open sensitive sheet" onPress={() => setSheet(true)} />
        </VStack>
        <BottomSheet open={sheet} onDismiss={() => setSheet(false)}>
          <VStack spacing={12}>
            <Text>Sensitive sheet content</Text>
            <Button title="Close sheet" onPress={() => setSheet(false)} />
          </VStack>
        </BottomSheet>
      </Screen>
    );
  },
});
