import { createCollection } from "@tanstack/db";
import { MutationObserver, QueryClient, type Mutation } from "@tanstack/query-core";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { mmkvMutationStorage } from "nitro-router/db";
import { cancelOfflineMutation, replaceOfflineMutation, setMutationStorage } from "nitro-router/state";
import { createTodo, fetchTodos, removeTodo, setDone } from "./api";
import { applyChanges, foldIntoCreate, type Change, type Todo } from "./logic";
import { changeShown } from "./shown";
import { createListStore, type ListSnapshot, type ListSource } from "./listStore";
import { CHANGE, changeQueue } from "./queue";

/**
 * Todos from a plain REST server, for an app with no local database. Query owns the fetching; a
 * TanStack DB collection holds the rows. A change made while offline is a Query mutation:
 * nitro-router pauses it, keeps it in MMKV across an app kill, and sends it in order once the
 * network is back. A change the server fails while online waits in the same queue and is retried.
 * This file only says where the queue is stored and how one change is sent.
 */
export const queryClient = new QueryClient();
setMutationStorage(mmkvMutationStorage("todo-rest.offline"));

const collection = createCollection(
  queryCollectionOptions({
    id: "todos",
    queryKey: ["todos"],
    queryClient,
    queryFn: () => fetchTodos("todos"),
    getKey: (todo: Todo) => todo.id,
    // Offline, the first fetch fails at once instead of retrying behind an empty screen; the
    // list loads when the network returns.
    retry: false,
    refetchOnReconnect: true,
    startSync: true,
    // Each handler queues the change and settles. The queue, not the optimistic row, carries the
    // change from here, so the list keeps showing it until the server has confirmed it.
    onInsert: async ({ transaction }) => {
      for (const { modified } of transaction.mutations) send({ op: "create", todo: modified });
    },
    onUpdate: async ({ transaction }) => {
      for (const { modified } of transaction.mutations) send({ op: "toggle", id: modified.id, done: modified.done });
    },
    onDelete: async ({ transaction }) => {
      for (const { original } of transaction.mutations) send({ op: "remove", id: original.id });
    },
  }),
);

queryClient.setMutationDefaults(CHANGE, {
  ...changeQueue,
  // The offline mutation id is stable across retries and restarts; the server treats it as the
  // key of a change it may already have stored.
  mutationFn: async (change: Change, context) => {
    const key = typeof context.meta?.offlineMutationId === "string" ? context.meta.offlineMutationId : undefined;
    if (change.op === "create") await createTodo("todos", change.todo, key);
    else if (change.op === "toggle") await setDone("todos", change.id, change.done, key);
    else await removeTodo("todos", change.id, key);
    // Show what the server now holds before this change leaves the queue, so the row never blinks.
    await collection.utils.refetch({ throwOnError: false }).catch(() => {});
  },
});

function send(change: Change) {
  if (change.op !== "create") {
    const unsent = unsentCreate(queryClient, (mutation) => {
      const queued = isChange(mutation) ? (mutation.state.variables as Change | undefined) : undefined;
      return queued?.op === "create" && queued.todo.id === change.id ? queued.todo : undefined;
    });
    const folded = foldIntoCreate(unsent?.todo, change);
    if (unsent !== undefined && folded !== undefined) {
      // The folded create takes the unsent one's place in one storage write; a delete drops it.
      if (folded.todo === null) cancelOfflineMutation(queryClient, unsent.mutation);
      else replaceOfflineMutation(queryClient, unsent.mutation, { op: "create", todo: folded.todo } satisfies Change);
      return;
    }
  }
  const observer = new MutationObserver<void, Error, Change>(queryClient, { mutationKey: CHANGE });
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

const isChange = (mutation: AnyMutation) => mutation.options.mutationKey?.[0] === CHANGE[0];

/** The changes still queued, oldest first: sent, waiting, or failed, but not yet confirmed. */
function queued(): Change[] {
  return queryClient
    .getMutationCache()
    .getAll()
    .filter((mutation) => isChange(mutation) && mutation.state.status !== "success" && mutation.state.status !== "idle")
    .sort((a, b) => a.state.submittedAt - b.state.submittedAt)
    .map((mutation) => mutation.state.variables as Change);
}

const store = createListStore<ListSnapshot>({
  read: () => ({
    items: applyChanges(collection.toArray, queued()),
    ready: collection.status !== "idle" && collection.status !== "loading",
  }),
  watch: (notify) => {
    const rows = collection.subscribeChanges(notify);
    const status = collection.on("status:change", notify);
    const queue = queryClient.getMutationCache().subscribe(notify);
    return () => {
      rows.unsubscribe();
      status();
      queue();
    };
  },
});

export const todos: ListSource = {
  title: "Todos",
  noun: { one: "todo", many: "todos" },
  useList: store.use,
  // A first load that failed leaves the collection refusing writes until it loads; the queue
  // still takes the new todo, and the list shows it from there.
  add: (todo) => (collection.status === "error" ? send({ op: "create", todo }) : void collection.insert(todo)),
  toggle: (id, done) => changeShown(collection, send, { op: "toggle", id, done }),
  remove: (id) => changeShown(collection, send, { op: "remove", id }),
};
