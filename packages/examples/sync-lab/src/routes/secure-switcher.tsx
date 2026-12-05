import { createFileRoute } from "nitro-router";
import { VStack } from "nitro-router/ui";
import { Text } from "nitro-ui-renderer";
import { Screen } from "../components/Screen";

// Can be captured, but is hidden in the app switcher.
export const Route = createFileRoute("/secure-switcher")({
  screen: { title: "Switcher only" },
  secure: { switcher: "blur" },
  component: () => (
    <Screen>
      <VStack spacing={8}>
        <Text>Screenshots work here; the app switcher hides it.</Text>
      </VStack>
    </Screen>
  ),
});
