import { createFileRoute } from "nitro-router";
import { ActionSheet, Alert, BottomSheet, Button, VStack } from "nitro-router/ui";
import { Text } from "../../../../components/Text";
import { useState } from "react";
import { Screen } from "../../../../components/Screen";

// Native dialogs resolve with the chosen action, or null when dismissed.
export const Route = createFileRoute("/_authed/_tabs/explore/dialogs")({
  screen: { title: "Dialogs" },
  component: function Dialogs() {
    const [result, setResult] = useState("none");
    const [sheetOpen, setSheetOpen] = useState(false);
    return (
      <Screen>
        <VStack spacing={12}>
          <Button
            title="Alert"
            onPress={() =>
              void Alert.show({
                title: "Delete note?",
                message: "This cannot be undone.",
                actions: [
                  { title: "Cancel", role: "cancel" },
                  { title: "Delete", role: "destructive" },
                ],
              }).then((action) => setResult(action?.title ?? "dismissed"))
            }
          />
          <Button
            title="Action sheet"
            onPress={() =>
              void ActionSheet.show({
                title: "Share note",
                actions: [{ title: "Copy link" }, { title: "Mail" }, { title: "Cancel", role: "cancel" }],
              }).then((action) => setResult(action?.title ?? "dismissed"))
            }
          />
          <Button title="Bottom sheet" onPress={() => setSheetOpen(true)} />
          <Text>{`Last choice: ${result}`}</Text>
          <BottomSheet
            open={sheetOpen}
            onDismiss={() => {
              setSheetOpen(false);
              setResult("bottom sheet closed");
            }}
          >
            <VStack spacing={12}>
              <Text>A component-driven bottom sheet, for content that isn't a route.</Text>
              <Button title="Close" onPress={() => setSheetOpen(false)} />
            </VStack>
          </BottomSheet>
        </VStack>
      </Screen>
    );
  },
});
