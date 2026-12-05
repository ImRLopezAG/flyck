import { createFileRoute } from "nitro-router";
import { Text } from "../../components/Text";
import { Screen } from "../../components/Screen";

export const Route = createFileRoute("/bars/landscape")({
  screen: { title: "Landscape", orientation: "landscape" },
  component: () => (
    <Screen>
      <Text>This screen asks for landscape</Text>
    </Screen>
  ),
});
