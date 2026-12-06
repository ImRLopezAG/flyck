import { ContextMenu, ListItem } from "nitro-router/ui";
import { SwipeActions } from "nitro-router/ui/ios";
import { noteTitle, rowSubtitle } from "./logic";
import type { Note } from "./schema";

/** A note's row: swipe it for Delete, or press and hold for the menu, as in Notes. */
export function NoteRow({ note, onOpen, onDelete }: { note: Note; onOpen: () => void; onDelete: () => void }) {
  return (
    <ContextMenu items={[{ title: "Delete", icon: "trash", destructive: true, onPress: onDelete }]}>
      <SwipeActions actions={[{ title: "Delete", icon: "trash", destructive: true }]} onAction={onDelete}>
        <ListItem title={noteTitle(note)} subtitle={rowSubtitle(note)} onPress={onOpen} />
      </SwipeActions>
    </ContextMenu>
  );
}
