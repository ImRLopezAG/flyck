import { createFileRoute } from "nitro-router";
import { Text } from "../../components/Text";
import { Screen } from "../../components/Screen";
import { slowLoad } from "../../dataLab";

export const Route = createFileRoute("/data/slow")({
  loader: () => slowLoad("slow", 2000),
  pendingMs: 300,
  staleTime: 30_000,
  screen: { title: "slow" },
  pendingComponent: () => (
    <Screen>
      <Text>{"slow: pendingComponent"}</Text>
    </Screen>
  ),
  errorComponent: ({ error }) => (
    <Screen>
      <Text>{`slow: errorComponent · ${(error as Error).message}`}</Text>
    </Screen>
  ),
  component: function Loaded() {
    const data = Route.useLoaderData();
    return (
      <Screen>
        <Text>{`${data.name}: loaded at ${data.loadedAt} · load #${data.count}`}</Text>
      </Screen>
    );
  },
});
