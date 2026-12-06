/// <reference types="bun" />
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { startServer, type NotesServer } from "../server/index";
import type { PullResponse, WireNote } from "../src/protocol";

let server: NotesServer;
beforeAll(async () => {
  server = await startServer({ port: 0 });
});
afterAll(() => server.stop());

const note = (id: string, updatedAt: number, title = id): WireNote => ({
  id,
  title,
  body: "",
  createdAt: 1,
  updatedAt,
  deletedAt: null,
});
const push = (notes: unknown[]) =>
  fetch(`${server.url}/sync/push`, { method: "POST", body: JSON.stringify({ notes }) });
const pull = async (since = 0) =>
  (await (await fetch(`${server.url}/sync/pull?since=${since}`)).json()) as PullResponse;

describe("mock sync server", () => {
  it("serves a pushed note to a later pull, and only what changed since the cursor", async () => {
    expect((await push([note("a", 10)])).status).toBe(200);
    const first = await pull();
    expect(first.notes.map((n) => n.id)).toContain("a");
    await push([note("b", 11)]);
    const next = await pull(first.cursor);
    expect(next.notes.map((n) => n.id)).toEqual(["b"]);
  });

  it("keeps the newer edit and ignores an older one", async () => {
    await push([note("c", 100, "new")]);
    await push([note("c", 50, "old")]);
    const all = await pull();
    expect(all.notes.find((n) => n.id === "c")?.title).toBe("new");
  });

  it("carries a delete as a tombstone", async () => {
    await push([{ ...note("d", 5), deletedAt: 9 }]);
    expect((await pull()).notes.find((n) => n.id === "d")?.deletedAt).toBe(9);
  });

  it("rejects malformed pushes and cursors", async () => {
    expect((await push([{ id: 1 }])).status).toBe(400);
    expect((await fetch(`${server.url}/sync/pull?since=-1`)).status).toBe(400);
  });

  it("lets a developer act as another install", async () => {
    const response = await fetch(`${server.url}/dev/edit`, {
      method: "POST",
      body: JSON.stringify({ id: "a", body: "from the other install" }),
    });
    expect(response.status).toBe(200);
    const a = (await pull()).notes.find((n) => n.id === "a");
    expect(a?.body).toBe("from the other install");
    expect(a?.title).toBe("a");
  });
});
