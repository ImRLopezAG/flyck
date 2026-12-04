import { useContext } from "react";
import { createFileRoute, notFound, useCanGoBack, useRouter } from "nitro-router";
import { Text } from "nitro-ui-renderer";
import { Screen } from "../../components/Screen";
import { Button } from "../../components/Button";
import { LabName } from "../__root";

export const Route = createFileRoute("/notes/$id")({
  loader: ({ params }) => {
    if (params.id === "missing") throw notFound();
    return { title: `Note ${params.id}` };
  },
  screen: { title: "Note" },
  component: function Note() {
    const { title } = Route.useLoaderData();
    const { id } = Route.useParams();
    const router = useRouter();
    const canGoBack = useCanGoBack();
    return (
      <Screen>
        <Text>{`${title} · id ${id} · provider ${useContext(LabName)} · canGoBack ${String(canGoBack)}`}</Text>
        <Button
          label={`Open note ${Number(id) + 1}`}
          onPress={() => void router.navigate({ to: "/notes/$id", params: { id: String(Number(id) + 1) } })}
        />
        <Button label="Router back" onPress={() => router.history.back()} />
      </Screen>
    );
  },
});
