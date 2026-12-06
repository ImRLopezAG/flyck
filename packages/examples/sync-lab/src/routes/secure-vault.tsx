import { createFileRoute } from "nitro-router";
import { VStack } from "nitro-router/ui";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";

// Blocks screenshots and recordings, and is hidden in the app switcher.
export const Route = createFileRoute("/secure-vault")({
  screen: { title: "Vault" },
  secure: true,
  component: () => (
    <Screen>
      <VStack spacing={8}>
        <Text>Account number 0000 1111 2222</Text>
        <Text>This screen is secure.</Text>
      </VStack>
    </Screen>
  ),
});
