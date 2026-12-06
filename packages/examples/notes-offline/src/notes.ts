import { useSyncExternalStore } from "react";
import { createCollection } from "@tanstack/db";
import { tursoCollectionOptions } from "nitro-router/db";
import database from "./database";
import { isBlank, newId } from "./logic";
import { notes, type Note } from "./schema";

type NotesCollection = ReturnType<typeof create>;

const create = (db: Awaited<typeof database>) =>
  createCollection(tursoCollectionOptions({ db, table: notes, getKey: (note: Note) => note.id, id: "notes" }));

let collection: NotesCollection | undefined;
let loading: Promise<NotesCollection> | undefined;

/** Opens the database (already migrated) and loads every note. The root route waits for it. */
export function loadNotes(): Promise<NotesCollection> {
  return (loading ??= (async () => {
    const created = create(await database);
    await created.preload();
    collection = created;
    return created;
  })());
}

function current(): NotesCollection {
  if (collection === undefined) throw new Error("Notes are not loaded yet");
  return collection;
}

// One snapshot per change, so React re-renders only when a note changed.
let snapshot: readonly Note[] = [];
let snapshotOf: NotesCollection | undefined;
const listeners = new Set<() => void>();
let subscription: { unsubscribe(): void } | undefined;

function read(): readonly Note[] {
  if (collection === undefined) return snapshot;
  // Cached: React calls this on every render, and a new array each time would loop. A change
  // event or a new subscription replaces the snapshot.
  if (snapshotOf !== collection) {
    snapshot = collection.toArray;
    snapshotOf = collection;
  }
  return snapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (collection !== undefined && subscription === undefined) {
    const watched = collection;
    subscription = watched.subscribeChanges(() => {
      snapshot = watched.toArray;
      listeners.forEach((notify) => notify());
    });
    snapshot = watched.toArray;
    snapshotOf = watched;
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      subscription?.unsubscribe();
      subscription = undefined;
    }
  };
}

/** Every note row, deleted ones included. Re-renders on any change, local or pulled. */
export const useAllNotes = (): readonly Note[] => useSyncExternalStore(subscribe, read, read);

/** One note row, or undefined while it does not exist (a new note that has not been typed into yet). */
export function useNote(id: string): Note | undefined {
  return useAllNotes().find((note) => note.id === id);
}

export function getNote(id: string): Note | undefined {
  return current().get(id);
}

/** Writes a note the first time it has text, and updates it after that. Every write is local. */
export async function saveNote(id: string, fields: { title: string; body: string }): Promise<void> {
  const notesCollection = current();
  const now = Date.now();
  const existing = notesCollection.get(id);
  if (existing === undefined) {
    if (isBlank(fields)) return;
    await notesCollection
      .insert({ id, ...fields, createdAt: now, updatedAt: now, deletedAt: null, dirty: 1 })
      .when("settled");
    return;
  }
  if (existing.title === fields.title && existing.body === fields.body) return;
  await notesCollection
    .update(id, (draft) => {
      draft.title = fields.title;
      draft.body = fields.body;
      draft.updatedAt = Math.max(now, existing.updatedAt + 1);
      draft.dirty = 1;
    })
    .when("settled");
}

/** Marks a note deleted. The row stays, so Undo can bring it back and sync can carry the delete. */
export async function deleteNote(id: string): Promise<void> {
  const notesCollection = current();
  const existing = notesCollection.get(id);
  if (existing === undefined || existing.deletedAt !== null) return;
  const now = Date.now();
  await notesCollection
    .update(id, (draft) => {
      draft.deletedAt = now;
      draft.updatedAt = Math.max(now, existing.updatedAt + 1);
      draft.dirty = 1;
    })
    .when("settled");
}

export async function restoreNote(id: string): Promise<void> {
  const notesCollection = current();
  const existing = notesCollection.get(id);
  if (existing === undefined || existing.deletedAt === null) return;
  await notesCollection
    .update(id, (draft) => {
      draft.deletedAt = null;
      draft.updatedAt = Math.max(Date.now(), existing.updatedAt + 1);
      draft.dirty = 1;
    })
    .when("settled");
}

/** Removes a note that was never worth keeping, such as an empty one the user backed out of. */
export async function discardNote(id: string): Promise<void> {
  const notesCollection = current();
  if (notesCollection.get(id) === undefined) return;
  await notesCollection.delete(id).when("settled");
}

export { newId };
