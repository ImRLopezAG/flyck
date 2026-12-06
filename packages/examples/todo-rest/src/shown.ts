import type { Change, Todo } from "./logic";

interface Rows {
  has(key: string): boolean;
  update(key: string, change: (draft: Todo) => void): unknown;
  delete(key: string): unknown;
}

/**
 * Applies a toggle or remove to a todo as the list shows it. A todo created offline is shown from
 * the queue and is not in the collection yet, which throws for an unknown key, so its change is
 * queued directly; the queue folds it into the todo's create.
 */
export function changeShown(rows: Rows, send: (change: Change) => void, change: Exclude<Change, { op: "create" }>) {
  if (!rows.has(change.id)) send(change);
  else if (change.op === "toggle") rows.update(change.id, (draft) => void (draft.done = change.done));
  else rows.delete(change.id);
}
