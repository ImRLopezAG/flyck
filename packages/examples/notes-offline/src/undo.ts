import { toast } from "nitro-router/ui";
import { deleteNote, restoreNote } from "./notes";

/** Deletes a note at once and offers Undo, as Keep does; there is no confirmation to dismiss first. */
export function deleteWithUndo(id: string): Promise<void> {
  return deleteNote(id).then(() => {
    toast({
      title: "Note deleted",
      position: "bottom",
      action: { label: "Undo", onPress: () => void restoreNote(id) },
    });
  });
}
