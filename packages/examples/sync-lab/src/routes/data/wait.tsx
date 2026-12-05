import { createFileRoute } from "nitro-router";
import { Text } from "../../components/Text";
import { Screen } from "../../components/Screen";
import { slowLoad } from "../../dataLab";

export const Route = createFileRoute("/data/wait")({
  loader: () => slowLoad("wait", 2000),
  pendingMs: Infinity,
  staleTime: 30_000,
  screen: { title: "wait" },
  pendingComponent: () => (
    <Screen>
      <Text>{"wait: pendingComponent"}</Text>
    </Screen>
  ),
  errorComponent: ({ error }) => (
    <Screen>
      <Text>{`wait: errorComponent · ${(error as Error).message}`}</Text>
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
