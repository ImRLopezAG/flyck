import { createFileRoute, useNavigate } from "nitro-router";
import { Text } from "nitro-ui-renderer";
import { Button } from "../../../components/Button";
import { Screen } from "../../../components/Screen";

export const Route = createFileRoute("/_tabs/b/")({
  screen: { title: "Library" },
  component: function Library() {
    const navigate = useNavigate();
    return (
      <Screen>
        <Text>Library tab</Text>
        <Button label="Open item 1" onPress={() => void navigate({ to: "/b/$id", params: { id: "1" } })} />
        <Button label="Inbox tab" onPress={() => void navigate({ to: "/a" })} />
      </Screen>
    );
  },
});
