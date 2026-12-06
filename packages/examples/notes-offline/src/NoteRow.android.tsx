import { ContextMenu, ListItem } from "nitro-router/ui";
import { noteTitle, rowSubtitle } from "./logic";
import type { Note } from "./schema";

/** A note's row: press and hold for the menu, as in Keep. */
export function NoteRow({ note, onOpen, onDelete }: { note: Note; onOpen: () => void; onDelete: () => void }) {
  return (
    <ContextMenu items={[{ title: "Delete", icon: "ic_delete", destructive: true, onPress: onDelete }]}>
      <ListItem title={noteTitle(note)} subtitle={rowSubtitle(note)} onPress={onOpen} />
    </ContextMenu>
  );
}
