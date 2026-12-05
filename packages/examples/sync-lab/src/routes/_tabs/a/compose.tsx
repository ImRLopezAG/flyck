import { createFileRoute, useNavigate } from "nitro-router";
import { Text } from "../../../components/Text";
import { Button } from "../../../components/Button";
import { Screen } from "../../../components/Screen";

export const Route = createFileRoute("/_tabs/a/compose")({
  presentation: "modal",
  screen: { title: "Compose" },
  component: function Compose() {
    const navigate = useNavigate();
    return (
      <Screen>
        <Text>Compose modal</Text>
        <Button label="Go to Library tab" onPress={() => void navigate({ to: "/b" })} />
        <Button label="Share (sheet)" onPress={() => void navigate({ to: "/a/share" })} />
      </Screen>
    );
  },
});
