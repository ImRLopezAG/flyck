import { toast } from "nitro-router/ui";
import type { ListSource } from "./listStore";
import { titleCase, type Todo } from "./logic";

/** Deletes a todo at once and offers Undo, as Reminders and Tasks do; there is no confirmation to dismiss first. */
export function removeWithUndo(source: ListSource, todo: Todo, bottomInset: number) {
  source.remove(todo.id);
  toast({
    title: `${titleCase(source.noun.one)} deleted`,
    position: "bottom",
    // Clears the add row's keyboard edge on iOS and the floating action button on Android.
    offset: bottomInset + 88,
    // Adding the same todo back, with its id and date, puts it where it was.
    action: {
      label: "Undo",
      onPress: () => source.add({ id: todo.id, title: todo.title, done: todo.done, createdAt: todo.createdAt }),
    },
  });
}
