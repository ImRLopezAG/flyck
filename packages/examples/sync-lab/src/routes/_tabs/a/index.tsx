import { createFileRoute, useNavigate } from "nitro-router";
import { Text } from "nitro-ui-renderer";
import { Button } from "../../../components/Button";
import { Screen } from "../../../components/Screen";
import { EventLog } from "../../../components/EventLog";
import { logged } from "../../../eventLog";

export const Route = createFileRoute("/_tabs/a/")({
  ...logged("inbox"),
  screen: { title: "Inbox" },
  component: function Inbox() {
    const navigate = useNavigate();
    return (
      <Screen>
        <EventLog />
        <Text>Inbox tab</Text>
        <Button label="Open message 1" onPress={() => void navigate({ to: "/a/$id", params: { id: "1" } })} />
        <Button label="Library item 7" onPress={() => void navigate({ to: "/b/$id", params: { id: "7" } })} />
        <Button label="Compose (modal)" onPress={() => void navigate({ to: "/a/compose" })} />
        <Button label="Share (sheet)" onPress={() => void navigate({ to: "/a/share" })} />
        <Button label="Draft (asks before leaving)" onPress={() => void navigate({ to: "/a/draft" })} />
        <Button label="Home" onPress={() => void navigate({ to: "/" })} />
      </Screen>
    );
  },
});
