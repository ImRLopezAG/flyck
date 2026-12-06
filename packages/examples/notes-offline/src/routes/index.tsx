import { Platform } from "nitro-ui-core";
import { createFileRoute, useNavigate } from "nitro-router";
import { Section } from "nitro-router/ui";
import { View } from "nitro-ui-renderer";
import { ComposeButton } from "../ComposeButton";
import { EmptyState, Page, SyncFooter } from "../components";
import { visibleNotes } from "../logic";
import { NoteRow } from "../NoteRow";
import { useAllNotes } from "../notes";
import { deleteWithUndo } from "../undo";
import { syncNow, useSyncLine } from "../sync";

const NEW_NOTE = { to: "/notes/$id", params: { id: "new" } } as const;

function removeWithUndo(id: string) {
  void deleteWithUndo(id);
}

// The notes list. `notes://?q=milk` opens with the search filled in. The header search filters
// title and body as you type. Everything here reads the local database, so it works offline.
export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { q?: string } =>
    typeof search.q === "string" && search.q !== "" ? { q: search.q } : {},
  screen: ({ theme }) => ({
    title: "Notes",
    // The grouped grey fills the whole screen on iOS. Android's Form paints `surface`, which is `background` there.
    contentBackgroundColor: Platform.OS === "ios" ? theme?.colors.card : theme?.colors.background,
    // Material 3: the bar at rest is the same surface as the page.
    ...(Platform.OS === "ios" ? {} : { headerBackgroundColor: theme?.colors.background }),
    headerLargeTitle: true,
    headerSearch: { param: "q", placeholder: "Search", hideWhenScrolling: false },
    headerRightItems: [
      { title: "Settings", icon: "gearshape", android: { icon: "ic_settings" }, to: "/settings" },
      // Android composes with the floating action button instead.
      ...(Platform.OS === "ios" ? [{ title: "New note", icon: "square.and.pencil", ...NEW_NOTE }] : []),
    ],
  }),
  component: function Notes() {
    const { q } = Route.useSearch();
    const all = useAllNotes();
    const navigate = useNavigate();
    const line = useSyncLine();
    const total = visibleNotes(all);
    const shown = q === undefined ? total : visibleNotes(all, q);
    return (
      <View layout={{ flex: 1 }}>
        {total.length === 0 ? (
          <EmptyState
            icon={{ ios: "note.text", android: "ic_notes" }}
            title="No Notes"
            text="Notes you write stay on this device."
          />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={{ ios: "magnifyingglass", android: "ic_search" }}
            title="No Results"
            text={`for "${q ?? ""}"`}
          />
        ) : (
          <Page>
            <Section>
              {shown.map((note) => (
                <NoteRow
                  key={note.id}
                  note={note}
                  onOpen={() => void navigate({ to: "/notes/$id", params: { id: note.id } })}
                  onDelete={() => removeWithUndo(note.id)}
                />
              ))}
            </Section>
            <SyncFooter line={line} onRetry={() => void syncNow().catch(() => {})} />
          </Page>
        )}
        <ComposeButton onPress={() => void navigate(NEW_NOTE)} />
      </View>
    );
  },
});
