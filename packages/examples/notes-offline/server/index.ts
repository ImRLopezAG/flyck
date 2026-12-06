/// <reference types="bun" />
// A mock sync server for the notes example. It stands in for Turso Cloud, which this example does
// not talk to: it keeps notes in memory, takes pushes and serves pulls over plain JSON. Newer edits
// win. Never use it outside local development: it has no authentication.
import type { PullResponse, PushRequest, WireNote } from "../src/protocol";

export interface NotesServer {
  url: string;
  stop(): void;
}

interface StoredNote extends WireNote {
  seq: number;
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: corsHeaders() });
const corsHeaders = () => ({ "access-control-allow-origin": "*", "access-control-allow-headers": "*" });

const isWireNote = (value: unknown): value is WireNote => {
  if (typeof value !== "object" || value === null) return false;
  const note = value as Record<string, unknown>;
  return (
    typeof note.id === "string" &&
    note.id !== "" &&
    typeof note.title === "string" &&
    typeof note.body === "string" &&
    Number.isFinite(note.createdAt) &&
    Number.isFinite(note.updatedAt) &&
    (note.deletedAt === null || Number.isFinite(note.deletedAt))
  );
};

/** Starts the server. `port: 0` picks a free port, for tests. */
export async function startServer(options: { port?: number } = {}): Promise<NotesServer> {
  const notes = new Map<string, StoredNote>();
  let seq = 0;
  /** Stores a note unless the server already has an edit at least as new. */
  const store = (note: WireNote) => {
    const existing = notes.get(note.id);
    if (existing !== undefined && existing.updatedAt >= note.updatedAt) return false;
    notes.set(note.id, { ...note, seq: ++seq });
    return true;
  };
  const server = Bun.serve({
    port: options.port ?? 8788,
    async fetch(request) {
      const url = new URL(request.url);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });
      if (request.method === "GET" && url.pathname === "/health") return json({ ok: true, notes: notes.size });
      if (request.method === "POST" && url.pathname === "/sync/push") {
        const body = (await request.json().catch(() => undefined)) as Partial<PushRequest> | undefined;
        if (!Array.isArray(body?.notes) || !body.notes.every(isWireNote)) return json({ error: "bad push" }, 400);
        const accepted = body.notes.filter(store).length;
        return json({ accepted, cursor: seq });
      }
      if (request.method === "GET" && url.pathname === "/sync/pull") {
        const since = Number(url.searchParams.get("since") ?? 0);
        if (!Number.isInteger(since) || since < 0) return json({ error: "bad cursor" }, 400);
        const changed = [...notes.values()]
          .filter((note) => note.seq > since)
          .sort((a, b) => a.seq - b.seq)
          .map(({ seq: _seq, ...note }): WireNote => note);
        return json({ cursor: seq, notes: changed } satisfies PullResponse);
      }
      // Development helper: act as another install that edits a note, so a pull has something to bring in.
      if (request.method === "POST" && url.pathname === "/dev/edit") {
        const body = (await request.json().catch(() => undefined)) as Partial<WireNote> | undefined;
        if (typeof body?.title !== "string" && typeof body?.body !== "string") return json({ error: "bad edit" }, 400);
        const now = Date.now();
        const existing = typeof body.id === "string" ? notes.get(body.id) : undefined;
        const note: WireNote = {
          id: body.id ?? `server-${now.toString(36)}`,
          title: body.title ?? existing?.title ?? "",
          body: body.body ?? existing?.body ?? "",
          createdAt: existing?.createdAt ?? now,
          updatedAt: Math.max(now, (existing?.updatedAt ?? 0) + 1),
          deletedAt: body.deletedAt ?? null,
        };
        store(note);
        return json({ note, cursor: seq });
      }
      if (request.method === "GET" && url.pathname === "/dev/notes") {
        return json([...notes.values()].map(({ seq: _seq, ...note }) => note));
      }
      return json({ error: "not found" }, 404);
    },
  });
  return { url: `http://localhost:${server.port}`, stop: () => void server.stop(true) };
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 8788);
  const server = await startServer({ port });
  console.log(`Notes mock sync server on ${server.url}`);
}
