import { useContext } from "react";
import {
  createFileRoute,
  notFound,
  openWindow,
  useCanGoBack,
  useRouter,
  useRouterState,
  useWindow,
} from "nitro-router";
import { useUserActivity } from "nitro-router/activity";
import { Text } from "../../components/Text";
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
    // Offers the note to Handoff and Spotlight while it is focused.
    useUserActivity({ title, to: "/notes/$id", params: { id }, spotlight: true });
    const canGoBack = useCanGoBack();
    // What opened the note: a link, a shortcut, Handoff, a widget or a Live Activity.
    const source = useRouterState({ select: (state) => (state.location.state as { source?: string }).source });
    return (
      <Screen>
        <Text>{`${title} · id ${id} · provider ${useContext(LabName)} · canGoBack ${String(canGoBack)}`}</Text>
        <Text>{`source ${source ?? "none"}`}</Text>
        <WindowLine />
        <Button
          label={`Open note ${Number(id) + 1}`}
          onPress={() => void router.navigate({ to: "/notes/$id", params: { id: String(Number(id) + 1) } })}
        />
        <Button label="Router back" onPress={() => router.history.back()} />
        <Button
          label={`Open note ${Number(id) + 10} in a new window`}
          onPress={() => void openWindow({ to: "/notes/$id", params: { id: String(Number(id) + 10) } })}
        />
      </Screen>
    );
  },
});

/** Which window the screen is in, for the multi-window lab. */
function WindowLine() {
  const window = useWindow();
  return <Text>{`window ${window.isPrimary ? "primary" : "secondary"}`}</Text>;
}
