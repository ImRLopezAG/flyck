import { createFileRoute, useNavigate } from "nitro-router";
import { View } from "nitro-ui-renderer";
import { Text } from "../../components/Text";
import { Button } from "../../components/Button";
import { Screen } from "../../components/Screen";

// A dark screen with light status bar content, which can hide the bar or open a landscape screen.
export const Route = createFileRoute("/bars/")({
  screen: { title: "Status bar", statusBarStyle: "light" },
  component: function Bars() {
    const navigate = useNavigate();
    return (
      <View layout={{ flex: 1 }} style={{ background: 0x1c1c3cff }}>
        <Screen>
          <Text color={0xffffffff}>Light status bar over a dark screen</Text>
          <Button label="Hide the status bar" onPress={() => void navigate({ to: "/bars/hidden" })} />
          <Button label="Open landscape" onPress={() => void navigate({ to: "/bars/landscape" })} />
        </Screen>
      </View>
    );
  },
});
