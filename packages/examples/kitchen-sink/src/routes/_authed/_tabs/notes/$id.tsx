import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, useNavigate } from "nitro-router";
import { Button, LoadingIndicator, VStack } from "nitro-router/ui";
import { Text, View } from "nitro-ui-renderer";
import { Screen } from "../../../../components/Screen";
import { knownNote, noteQuery } from "../../../../queryClient";

// A loader-backed detail screen. Press-in on a link preloads it; a slow load pushes the screen
// with its pending component, then swaps in the data.
export const Route = createFileRoute("/_authed/_tabs/notes/$id")({
  loader: async ({ context, params }) => {
    const note = await context.queryClient.ensureQueryData(noteQuery(params.id));
    if (note === undefined) throw notFound();
    return { title: note.title };
  },
  pendingMs: 300,
  // The list already holds the note's title, so the bar shows it while the rest loads below.
  pendingComponent: function NotePending() {
    const { id } = Route.useParams();
    if (knownNote(id) === undefined) {
      return (
        <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <LoadingIndicator />
        </View>
      );
    }
    return (
      <Screen>
        <LoadingIndicator />
      </Screen>
    );
  },
  notFoundComponent: () => (
    <Screen>
      <Text fontSize={20}>Note not found</Text>
      <Text>It may have been deleted.</Text>
    </Screen>
  ),
  // The header title is the note's title: from the loader's data, or from the list before then.
  // A note reads full height: the tab bar and the player above it hide while it shows.
  screen: ({ loaderData, params }) => ({
    title: loaderData?.title ?? knownNote(params.id)?.title ?? "Note",
    tabBarHidden: true,
  }),
  component: function NoteDetail() {
    const { id } = Route.useParams();
    const { data: note } = useSuspenseQuery(noteQuery(id));
    const navigate = useNavigate();
    return (
      <Screen>
        <VStack spacing={12}>
          <Text>{note?.body ?? ""}</Text>
          <Button title="Play something" onPress={() => void navigate({ to: "/queue", slot: "player" })} />
          <Button title="Open note 42" to="/notes/$id" params={{ id: "42" }} />
        </VStack>
      </Screen>
    );
  },
});
