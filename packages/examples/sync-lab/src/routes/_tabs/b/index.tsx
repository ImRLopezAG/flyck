import { createFileRoute, useNavigate } from "nitro-router";
import { Text } from "../../../components/Text";
import { Button } from "../../../components/Button";
import { Screen } from "../../../components/Screen";
import { EventLog } from "../../../components/EventLog";
import { logged } from "../../../eventLog";

export const Route = createFileRoute("/_tabs/b/")({
  ...logged("library"),
  screen: { title: "Library" },
  component: function Library() {
    const navigate = useNavigate();
    return (
      <Screen>
        <EventLog />
        <Text>Library tab</Text>
        <Button label="Open item 1" onPress={() => void navigate({ to: "/b/$id", params: { id: "1" } })} />
        <Button label="Inbox tab" onPress={() => void navigate({ to: "/a" })} />
      </Screen>
    );
  },
});
