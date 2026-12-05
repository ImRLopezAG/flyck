import { createFileRoute } from "nitro-router";
import { Text } from "../../../components/Text";
import { Screen } from "../../../components/Screen";
import { slowLoad } from "../../../dataLab";

export const Route = createFileRoute("/data/row/$id")({
  loader: ({ params }) => slowLoad(`row ${params.id}`, 1000),
  staleTime: 30_000,
  screen: { title: "Row" },
  component: function Row() {
    const data = Route.useLoaderData();
    return (
      <Screen>
        <Text>{`${data.name}: loaded at ${data.loadedAt} · load #${data.count}`}</Text>
      </Screen>
    );
  },
});
