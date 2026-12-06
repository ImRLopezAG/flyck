import { createCollection, localStorageCollectionOptions } from "@tanstack/db";
import { MMKV } from "nitro-mmkv";
import { createOutbox } from "nitro-router/db";
import { cancelOfflineMutation, replaceOfflineMutation } from "nitro-router/state";
import { createTodo, removeTodo, setDone } from "./api";
import { createListStore, type ListSnapshot, type ListSource } from "./listStore";
import { foldIntoCreate, type Change, type Todo } from "./logic";
import { unsentCreate, waitingEdits } from "./queue";
import { queryClient } from "./todos";

/**
 * Shopping lives on the device first: a local collection in MMKV, so the list is always there and
 * every edit shows at once. Its collection handlers also hand each change to nitro-router's
 * outbox, which keeps it across an app kill and sends it to the same REST server, in order, once
 * the network is back. Nothing here reads from the server.
 */
const OUTBOX_ID = "todo-rest";

const outbox = createOutbox({
  queryClient,
  id: OUTBOX_ID,
  handlers: {
    // The offline mutation id is stable across retries and restarts; the server treats it as the
    // key of a change it may already have stored.
    create: (todo: Todo, context) => createTodo("shopping", todo, keyOf(context.meta)),
    toggle: (value: { id: string; done: boolean }, context) =>
      setDone("shopping", value.id, value.done, keyOf(context.meta)),
    remove: (value: { id: string }, context) => removeTodo("shopping", value.id, keyOf(context.meta)),
  },
});

/** Queues a change, folding it into the todo's create when the server never stored that create. */
async function enqueue(change: Change) {
  if (change.op === "create") return outbox.enqueue("create", change.todo);
  const unsent = unsentCreate(queryClient, (mutation) => {
    const [scope, id, name] = (mutation.options.mutationKey ?? []) as unknown[];
    const todo = mutation.state.variables as Todo | undefined;
    return scope === "nitro-router.outbox" && id === OUTBOX_ID && name === "create" && todo?.id === change.id
      ? todo
      : undefined;
  });
  const folded = foldIntoCreate(unsent?.todo, change);
  if (unsent !== undefined && folded !== undefined) {
    // The folded create takes the unsent one's place in one storage write; a delete drops it and
    // the edits queued behind it. A create with other changes queued behind it is not replaced:
    // this change queues after them.
    if (folded.todo === null) {
      const edits = waitingEdits(queryClient, (mutation) => {
        const [scope, id, name] = (mutation.options.mutationKey ?? []) as unknown[];
        const value = mutation.state.variables as { id?: unknown } | undefined;
        return scope === "nitro-router.outbox" && id === OUTBOX_ID && name !== "create" && value?.id === change.id;
      });
      // One save, so an app kill keeps the create and its edits together or drops them together.
      return cancelOfflineMutation(queryClient, [unsent.mutation, ...edits]);
    }
    if (replaceOfflineMutation(queryClient, unsent.mutation, folded.todo) !== undefined) return;
  }
  if (change.op === "toggle") await outbox.enqueue("toggle", { id: change.id, done: change.done });
  else await outbox.enqueue("remove", { id: change.id });
}

function keyOf(meta: Record<string, unknown> | undefined) {
  return typeof meta?.offlineMutationId === "string" ? meta.offlineMutationId : undefined;
}

const mmkv = new MMKV({ id: "todo-rest.shopping" });

const collection = createCollection(
  localStorageCollectionOptions<Todo>({
    id: "shopping",
    storageKey: "shopping",
    getKey: (todo) => todo.id,
    storage: {
      getItem: (key) => mmkv.getString(key) ?? null,
      setItem: (key, value) => mmkv.set(key, value),
      removeItem: (key) => void mmkv.remove(key),
    },
    // Hermes has no window to announce storage changes between tabs.
    storageEventApi: { addEventListener: () => {}, removeEventListener: () => {} },
    onInsert: async ({ transaction }) => {
      for (const { modified } of transaction.mutations) await enqueue({ op: "create", todo: modified });
    },
    onUpdate: async ({ transaction }) => {
      for (const { modified } of transaction.mutations)
        await enqueue({ op: "toggle", id: modified.id, done: modified.done });
    },
    onDelete: async ({ transaction }) => {
      for (const { original } of transaction.mutations) await enqueue({ op: "remove", id: original.id });
    },
  }),
);

/** The ids of items with a change still queued, so their rows can say so. */
function waitingIds(): Set<string> {
  const ids = new Set<string>();
  for (const mutation of queryClient.getMutationCache().getAll()) {
    const key = mutation.options.mutationKey;
    if (key?.[0] !== "nitro-router.outbox" || key[1] !== OUTBOX_ID) continue;
    if (mutation.state.status === "success" || mutation.state.status === "idle") continue;
    const id = (mutation.state.variables as { id?: unknown } | undefined)?.id;
    if (typeof id === "string") ids.add(id);
  }
  return ids;
}

const store = createListStore<ListSnapshot>({
  read: () => {
    const waiting = waitingIds();
    return {
      items: collection.toArray.map((todo) => ({ ...todo, waiting: waiting.has(todo.id) })),
      ready: true,
    };
  },
  watch: (notify) => {
    const rows = collection.subscribeChanges(notify);
    const queue = queryClient.getMutationCache().subscribe(notify);
    return () => {
      rows.unsubscribe();
      queue();
    };
  },
});

export const shopping: ListSource = {
  title: "Shopping",
  noun: { one: "item", many: "items" },
  useList: store.use,
  add: (todo) => void collection.insert(todo),
  toggle: (id, done) => void collection.update(id, (draft) => void (draft.done = done)),
  remove: (id) => void collection.delete(id),
};
