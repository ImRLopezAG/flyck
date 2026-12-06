import { ContextMenu, ListItem, SwipeActions, type PlatformIcon } from "nitro-router/ui";
import { noteTitle, rowSubtitle } from "./logic";
import type { Note } from "./schema";

const TRASH: PlatformIcon = { ios: "trash", android: "ic_delete" };

/**
 * A note's row: swipe it for Delete, as in Notes and Keep, or press and hold for the menu. The
 * preview is one line, ending in an ellipsis.
 */
export function NoteRow({ note, onOpen, onDelete }: { note: Note; onOpen: () => void; onDelete: () => void }) {
  return (
    <ContextMenu items={[{ title: "Delete", icon: TRASH, destructive: true, onPress: onDelete }]}>
      <SwipeActions trailing={[{ title: "Delete", icon: TRASH, destructive: true, onPress: onDelete }]}>
        <ListItem
          title={noteTitle(note)}
          titleLines={1}
          titleWeight="semibold"
          subtitle={rowSubtitle(note)}
          subtitleLines={1}
          onPress={onOpen}
        />
      </SwipeActions>
    </ContextMenu>
  );
}
