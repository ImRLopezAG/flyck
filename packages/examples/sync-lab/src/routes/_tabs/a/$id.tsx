import { createFileRoute, useNavigate } from "nitro-router";
import { Text } from "nitro-ui-renderer";
import { Button } from "../../../components/Button";
import { Screen } from "../../../components/Screen";

export const Route = createFileRoute("/_tabs/a/$id")({
  screen: { title: "Message" },
  component: function Message() {
    const { id } = Route.useParams();
    const navigate = useNavigate();
    return (
      <Screen>
        <Text>{`Message ${id}`}</Text>
        <Button
          label={`Open message ${Number(id) + 1}`}
          onPress={() => void navigate({ to: "/a/$id", params: { id: String(Number(id) + 1) } })}
        />
        <Button label="Share (sheet)" onPress={() => void navigate({ to: "/a/share" })} />
      </Screen>
    );
  },
});
