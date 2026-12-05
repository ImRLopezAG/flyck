import { createFileRoute, useScreenOptions } from "nitro-router";
import { Text } from "../../components/Text";
import { Screen } from "../../components/Screen";

export const Route = createFileRoute("/bars/hidden")({
  screen: { title: "Hidden status bar" },
  component: function Hidden() {
    useScreenOptions({ statusBarHidden: true });
    return (
      <Screen>
        <Text>The status bar is hidden</Text>
      </Screen>
    );
  },
});
