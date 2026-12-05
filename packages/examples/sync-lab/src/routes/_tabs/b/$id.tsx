import { createFileRoute } from "nitro-router";
import { Text } from "../../../components/Text";
import { Screen } from "../../../components/Screen";

export const Route = createFileRoute("/_tabs/b/$id")({
  screen: { title: "Item" },
  component: function Item() {
    const { id } = Route.useParams();
    return (
      <Screen>
        <Text>{`Item ${id}`}</Text>
      </Screen>
    );
  },
});
