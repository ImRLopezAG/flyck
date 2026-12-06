import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "nitro-router";
import { Form, ListItem, Section } from "nitro-router/ui";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { notesQuery } from "../../../../queryClient";

export const Route = createFileRoute("/_authed/_tabs/notes/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(notesQuery),
  screen: {
    title: "Notes",
    // A large title that collapses as the list scrolls, on iOS. Android keeps its standard top bar.
    headerLargeTitle: true,
    // A native bar button that opens the compose modal.
    headerRightItems: [{ icon: "square.and.pencil", title: "New note", android: { icon: "ic_add" }, to: "/notes/new" }],
  },
  component: function Notes() {
    const { data: notes } = useSuspenseQuery(notesQuery);
    const navigate = useNavigate();
    return (
      <ScrollView>
        <ScrollViewContent>
          <Form>
            <Section header="All notes" footer="Note 7 loads slowly, to show the pending screen.">
              {notes.map((note) => (
                <ListItem
                  key={note.id}
                  title={note.title}
                  subtitle={note.body}
                  // A preview line, as Notes and Keep show it; the note itself has the rest.
                  subtitleLines={1}
                  onPress={() => void navigate({ to: "/notes/$id", params: { id: note.id } })}
                />
              ))}
              <ListItem
                title="A missing note"
                subtitle="Shows the route's not-found screen"
                onPress={() => void navigate({ to: "/notes/$id", params: { id: "missing" } })}
              />
            </Section>
          </Form>
        </ScrollViewContent>
      </ScrollView>
    );
  },
});
