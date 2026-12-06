import { MutationObserver, type Mutation, type QueryClient } from "@tanstack/query-core";
import { cancelOfflineMutation, OFFLINE_SCOPE, replaceOfflineMutation } from "nitro-router/state";
import { foldIntoCreate, type Change, type Todo } from "./logic";

/** The mutation key of every todo change sent to the server. */
export const CHANGE = ["todos", "change"] as const;

/**
 * Every change goes through nitro-router's durable queue, online or not: a send the server
 * fails is retried with backoff, waits behind earlier changes, and is kept across an app kill.
 */
export const changeQueue = { scope: { id: OFFLINE_SCOPE } };

/**
 * Queues one todo change. An edit to a todo whose create the server never stored is folded into
 * that create when the create is still the last change waiting; otherwise it queues behind it.
 */
export function sendChange(client: QueryClient, change: Change) {
  if (change.op !== "create") {
    const unsent = unsentCreate(client, (mutation) => {
      const queued = isChange(mutation) ? (mutation.state.variables as Change | undefined) : undefined;
      return queued?.op === "create" && queued.todo.id === change.id ? queued.todo : undefined;
    });
    const folded = foldIntoCreate(unsent?.todo, change);
    if (unsent !== undefined && folded !== undefined) {
      // The folded create takes the unsent one's place in one storage write. A delete drops it,
      // and every edit queued behind it, which would otherwise reach the server for a todo it never
      // had, in one save.
      if (folded.todo === null) {
        const editOf = (mutation: AnyMutation) => {
          const queued = isChange(mutation) ? (mutation.state.variables as Change | undefined) : undefined;
          return queued !== undefined && queued.op !== "create" && queued.id === change.id;
        };
        cancelOfflineMutation(client, [unsent.mutation, ...waitingEdits(client, editOf)]);
        return;
      }
      const create: Change = { op: "create", todo: folded.todo };
      if (replaceOfflineMutation(client, unsent.mutation, create) !== undefined) return;
    }
  }
  const observer = new MutationObserver<void, Error, Change>(client, { mutationKey: CHANGE });
  // A paused (offline) change settles much later; a failure stays in the queue and is reported there.
  observer.mutate(change).catch(() => {});
}

// oxlint-disable-next-line no-explicit-any -- every mutation in the cache, whatever its types
type AnyMutation = Mutation<any, any, any, any>;

/**
 * The queued create of a todo that the server has not stored: waiting offline, or given up on.
 * A create on its way right now is left alone; the queue sends the next change after it.
 */
export function unsentCreate(client: QueryClient, createOf: (mutation: AnyMutation) => Todo | undefined) {
  for (const mutation of client.getMutationCache().getAll()) {
    if (!mutation.state.isPaused && mutation.state.status !== "error") continue;
    const todo = createOf(mutation);
    if (todo !== undefined) return { mutation, todo };
  }
  return undefined;
}

/**
 * The queued edits `isEdit` picks out that have not reached the server: paused behind an unsent
 * create, or given up on. Deleting a todo the server never stored cancels them with the create.
 */
export function waitingEdits(client: QueryClient, isEdit: (mutation: AnyMutation) => boolean) {
  return client
    .getMutationCache()
    .getAll()
    .filter((mutation) => (mutation.state.isPaused || mutation.state.status === "error") && isEdit(mutation));
}

export const isChange = (mutation: AnyMutation) => {
  const key = mutation.options.mutationKey;
  return key?.length === CHANGE.length && CHANGE.every((part, i) => key[i] === part);
};
