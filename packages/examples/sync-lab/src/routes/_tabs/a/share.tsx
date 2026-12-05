import { createFileRoute, useNavigate } from "nitro-router";
import { Text } from "../../../components/Text";
import { Button } from "../../../components/Button";
import { Screen } from "../../../components/Screen";

export const Route = createFileRoute("/_tabs/a/share")({
  presentation: "sheet",
  screen: { title: "Share" },
  component: function Share() {
    const navigate = useNavigate();
    return (
      <Screen>
        <Text>Share sheet</Text>
        <Button label="Go to Inbox" onPress={() => void navigate({ to: "/a" })} />
      </Screen>
    );
  },
});
