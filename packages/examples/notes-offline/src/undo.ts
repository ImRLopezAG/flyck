import { toast } from "nitro-router/ui";
import { deleteNote, restoreNote } from "./notes";

/** Deletes a note at once and offers Undo, as Keep does; there is no confirmation to dismiss first. */
export function deleteWithUndo(id: string): Promise<void> {
  return deleteNote(id).then(() => {
    toast({
      title: "Note deleted",
      position: "bottom",
      // Clears the list's bottom search bar on iOS and the floating action button on Android.
      offset: 88,
      action: { label: "Undo", onPress: () => void restoreNote(id) },
    });
  });
}
