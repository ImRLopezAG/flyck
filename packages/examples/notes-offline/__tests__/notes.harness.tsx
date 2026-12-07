import "@flyck/db/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { createCollection } from "@tanstack/db";
import { createSync, drizzle, runMigrations, syncDatabase, turso, tursoCollectionOptions } from "@flyck/db";
import { eq } from "drizzle-orm";
import { visibleNotes } from "../src/logic";
import { notes, type Note } from "../src/schema";
import { pullChanges, pushChanges, type TransportConfig } from "../src/transport";

// The notes example's data layer against the real Turso database on the device. Start the mock sync
// server with `bun run server` first; on Android also run `adb reverse tcp:8788 tcp:8788`.

const SERVER = "http://localhost:8788";
// The same table drizzle/20261206000000_notes creates.
const MIGRATION = [
  "CREATE TABLE notes (id text PRIMARY KEY, title text DEFAULT '' NOT NULL, body text DEFAULT '' NOT NULL, created_at integer NOT NULL, updated_at integer NOT NULL, deleted_at integer, dirty integer DEFAULT 0 NOT NULL)",
];

const stamp = Date.now();
let counter = 0;
const nextPath = (label: string) => `harness-notes-${label}-${stamp}-${counter++}.db`;

async function open(path: string, transport: TransportConfig = config()) {
  const client = await turso({ path });
  // The app does the same at startup: push() and pull() talk to the mock server. This happens before
  // the collection exists, so a pull() refreshes it as it does in the app.
  client.push = () => pushChanges(client, transport);
  client.pull = () => pullChanges(client, transport);
  await runMigrations(client, [{ name: "notes", hash: "notes", sql: MIGRATION }]);
  const db = drizzle(client);
  const collection = createCollection(tursoCollectionOptions({ db, table: notes, getKey: (note: Note) => note.id }));
  await collection.preload();
  return { client, db, collection };
}

const config = (url = SERVER) => {
  let cursor = 0;
  return {
    serverUrl: () => url,
    cursor: () => cursor,
    saveCursor: (next: number) => void (cursor = next),
  } satisfies TransportConfig;
};

const row = (id: string, over: Partial<Note> = {}): Note => ({
  id,
  title: id,
  body: "",
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
  dirty: 1,
  ...over,
});

describe("notes with no sync configured", () => {
  it("creates, edits and deletes notes and keeps them across a reopen, with no network requests", async () => {
    const path = nextPath("local");
    const realFetch = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = ((...args: Parameters<typeof fetch>) => {
      requests++;
      return realFetch(...args);
    }) as typeof fetch;
    try {
      const first = await open(path);
      await first.collection.insert(row("a", { title: "Milk" })).when("settled");
      await first.collection.insert(row("b", { title: "Eggs" })).when("settled");
      await first.collection.update("a", (draft) => void (draft.body = "2 litres")).when("settled");
      await first.collection.update("b", (draft) => void (draft.deletedAt = 5)).when("settled");
      first.client.close();

      const second = await open(path);
      const all = second.collection.toArray;
      expect(visibleNotes(all).map((note) => [note.id, note.body])).toEqual([["a", "2 litres"]]);
      expect(all.find((note) => note.id === "b")?.deletedAt).toBe(5);
      second.client.close();
      expect(requests).toBe(0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("notes with the optional mock sync", () => {
  it("keeps an offline edit pending, then pushes it and a second install pulls it", async () => {
    const one = await open(nextPath("one"));
    const two = await open(nextPath("two"));
    try {
      await one.collection
        .insert(row(`offline-${stamp}`, { title: "Written offline", updatedAt: Date.now() }))
        .when("settled");
      // No server at this address: the push fails and the note stays marked as a local change.
      await expect(pushChanges(one.client, config("http://localhost:1"))).rejects.toThrow();
      expect((await one.db.select().from(notes).where(eq(notes.dirty, 1))).length).toBe(1);

      // The network returns.
      await one.client.push();
      expect((await one.db.select().from(notes).where(eq(notes.dirty, 1))).length).toBe(0);

      expect(await two.client.pull()).toBe(true);
      expect(two.collection.toArray.some((note) => note.title === "Written offline")).toBe(true);
    } finally {
      one.client.close();
      two.client.close();
    }
  });

  it("brings in an edit made on another install, and the newer edit wins", async () => {
    const id = `shared-${stamp}`;
    const one = await open(nextPath("win-one"));
    try {
      await one.collection.insert(row(id, { title: "Mine", updatedAt: Date.now() })).when("settled");
      await one.client.push();
      await one.client.pull();
      const edited = await fetch(`${SERVER}/dev/edit`, {
        method: "POST",
        body: JSON.stringify({ id, title: "Edited elsewhere" }),
      });
      expect(edited.status).toBe(200);
      expect(await one.client.pull()).toBe(true);
      expect(one.collection.toArray.find((note) => note.id === id)?.title).toBe("Edited elsewhere");
    } finally {
      one.client.close();
    }
  });

  it("pushes one batch for three quick edits and syncs on demand", async () => {
    const { client, collection } = await open(nextPath("sched"));
    const calls: string[] = [];
    client.push = async () => {
      calls.push("push");
      await pushChanges(client, config());
    };
    client.pull = async () => {
      calls.push("pull");
      return false;
    };
    const sync = createSync({ db: client, push: { debounce: 300 } });
    try {
      for (const title of ["one", "two", "three"])
        await collection.insert(row(`quick-${title}-${stamp}`, { title, updatedAt: Date.now() })).when("settled");
      await waitFor(() => expect(calls.filter((call) => call === "push").length).toBe(1), { timeout: 5000 });
      await syncDatabase(client);
      expect(calls).toEqual(["push", "push", "pull"]);
    } finally {
      sync.dispose();
      client.close();
    }
  });
});
