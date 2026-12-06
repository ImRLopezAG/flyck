/** What every list in the app holds. The server stores exactly this. */
export interface Todo {
  id: string;
  title: string;
  done: boolean;
  createdAt: number;
}

/** A change the server has not confirmed yet. */
export type Change =
  | { op: "create"; todo: Todo }
  | { op: "toggle"; id: string; done: boolean }
  | { op: "remove"; id: string };

/** A todo as the list shows it: `waiting` while a change to it has not reached the server. */
export interface ShownTodo extends Todo {
  waiting: boolean;
}

export const isBlank = (text: string) => text.trim() === "";

let counter = 0;
/** A new id, chosen on the device so a replayed create keeps it and the server can recognise it. */
export const newId = () =>
  `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * The rows the server last returned with the changes it has not confirmed laid on top, in the
 * order they were made. This is what keeps the list right offline, and after the app was killed
 * with changes still queued.
 */
export function applyChanges(rows: readonly Todo[], changes: readonly Change[]): ShownTodo[] {
  const shown = new Map<string, ShownTodo>(rows.map((row) => [row.id, { ...row, waiting: false }]));
  for (const change of changes) {
    if (change.op === "create") {
      if (!shown.has(change.todo.id)) shown.set(change.todo.id, { ...change.todo, waiting: true });
    } else if (change.op === "remove") {
      shown.delete(change.id);
    } else {
      const row = shown.get(change.id);
      if (row !== undefined) shown.set(change.id, { ...row, done: change.done, waiting: true });
    }
  }
  return [...shown.values()];
}

/**
 * A change to a todo whose create the server never stored (still queued offline, or failed) can't
 * be sent on its own: the server would answer 404 for good. Instead, the create goes out carrying
 * the change, or, for a remove, neither is sent. Returns undefined when there is no such create.
 */
export function foldIntoCreate(unsent: Todo | undefined, change: Change): { todo: Todo | null } | undefined {
  if (unsent === undefined || change.op === "create") return undefined;
  return { todo: change.op === "remove" ? null : { ...unsent, done: change.done } };
}

/** Open todos in the order they were added, then the completed ones, newest first. */
export function splitTodos<T extends Todo>(rows: readonly T[]): { open: T[]; completed: T[] } {
  return {
    open: rows.filter((row) => !row.done).sort((a, b) => a.createdAt - b.createdAt),
    completed: rows.filter((row) => row.done).sort((a, b) => b.createdAt - a.createdAt),
  };
}

export type SyncLine =
  | { kind: "hidden" }
  | { kind: "offline"; text: string }
  | { kind: "syncing"; text: string }
  | { kind: "waiting"; text: string }
  | { kind: "failed"; text: string };

const changes = (count: number) => `${count} ${count === 1 ? "change" : "changes"}`;

/**
 * The one quiet line under a list. Nothing at all while everything is in sync, as in Reminders:
 * a note appears only when the device is offline, changes are on their way, or some gave up.
 */
export function syncLine(input: { online: boolean; pending: number; failed: number }): SyncLine {
  if (input.failed > 0) return { kind: "failed", text: `Couldn’t sync ${changes(input.failed)}. Tap to retry.` };
  if (!input.online)
    return {
      kind: "offline",
      text: input.pending > 0 ? `Offline · ${changes(input.pending)} waiting` : "Offline",
    };
  if (input.pending > 0) return { kind: "syncing", text: "Syncing…" };
  return { kind: "hidden" };
}

/** "todo" as "Todo": iOS titles are in Title Case, Android's stay in sentence case. */
export const titleCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
