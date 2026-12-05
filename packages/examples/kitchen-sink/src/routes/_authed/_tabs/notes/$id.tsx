import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, useNavigate } from "nitro-router";
import { Button, LoadingIndicator, VStack } from "nitro-router/ui";
import { View } from "nitro-ui-renderer";
import { Text } from "../../../../components/Text";
import { Screen } from "../../../../components/Screen";
import { noteQuery } from "../../../../queryClient";

// A loader-backed detail screen. Press-in on a link preloads it; a slow load pushes the screen
// with its pending component, then swaps in the data.
export const Route = createFileRoute("/_authed/_tabs/notes/$id")({
  loader: async ({ context, params }) => {
    const note = await context.queryClient.ensureQueryData(noteQuery(params.id));
    if (note === undefined) throw notFound();
    return { title: note.title };
  },
  pendingMs: 300,
  pendingComponent: () => (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <LoadingIndicator />
    </View>
  ),
  notFoundComponent: () => (
    <Screen>
      <Text fontSize={20}>Note not found</Text>
      <Text>It may have been deleted.</Text>
    </Screen>
  ),
  // The header title comes from the loader's data.
  // A note reads full height: the tab bar and the player above it hide while it shows.
  screen: ({ loaderData }) => ({ title: loaderData?.title ?? "Note", tabBarHidden: true }),
  component: function NoteDetail() {
    const { id } = Route.useParams();
    const { data: note } = useSuspenseQuery(noteQuery(id));
    const navigate = useNavigate();
    return (
      <Screen>
        <VStack spacing={12}>
          <Text fontSize={22}>{note?.title ?? ""}</Text>
          <Text>{note?.body ?? ""}</Text>
          <Button title="Play something" onPress={() => void navigate({ to: "/queue", slot: "player" })} />
          <Button title="Open note 42" to="/notes/$id" params={{ id: "42" }} />
        </VStack>
      </Screen>
    );
  },
});
