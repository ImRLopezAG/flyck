import { createFileRoute } from "nitro-router";
import { Text } from "../../../components/Text";
import { Screen } from "../../../components/Screen";

// Platform variants: each build bundles only its own file.
export const Route = createFileRoute("/_tabs/a/platform")({
  screen: { title: "iOS" },
  component: () => (
    <Screen>
      <Text>Platform variant: iOS</Text>
    </Screen>
  ),
});
