import { createFileRoute } from "nitro-router";
import { Text } from "../../../components/Text";
import { Screen } from "../../../components/Screen";

export const Route = createFileRoute("/_tabs/c/$row")({
  screen: ({ params }) => ({ title: `Row ${params.row}` }),
  component: function Row() {
    const { row } = Route.useParams();
    return (
      <Screen>
        <Text>{`Row ${row}`}</Text>
      </Screen>
    );
  },
});
