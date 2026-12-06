/// <reference types="bun" />
// The todo example's development backend: two plain REST lists kept in memory. Never use it outside
// local development: there is no authentication and nothing is persisted.
//
//   GET    /api/:list           every item, oldest first
//   POST   /api/:list           add one: { id, title, done?, createdAt? }; a repeated id changes nothing
//   PATCH  /api/:list/:id       change { title?, done? }
//   DELETE /api/:list/:id       remove one; removing a missing one is fine
//
// `:list` is `todos` or `shopping`. Writes are idempotent, so the app can replay one it already sent.
// Three routes exist only for development and tests:
//
//   GET  /dev/log               the writes received since start, in order, repeats included
//   POST /dev/reset             back to the seed data, with an empty log
//   POST /dev/fail?count=N      answer the next N writes with 503, to see a failed sync

export interface Item {
  id: string;
  title: string;
  done: boolean;
  createdAt: number;
}

export interface LoggedWrite {
  seq: number;
  method: string;
  list: string;
  id: string;
  /** The `idempotency-key` header, which the app sets to its offline mutation id. */
  key?: string;
  /** Whether the write changed anything; a replay of one already stored does not. */
  applied: boolean;
}

export interface TodoServer {
  url: string;
  stop(): void;
}

const LISTS = ["todos", "shopping"] as const;
type ListName = (typeof LISTS)[number];
const isList = (name: string | undefined): name is ListName => LISTS.includes(name as ListName);

const json = (body: unknown, status = 200) => Response.json(body, { status });

function seed(): Record<ListName, Item[]> {
  const now = Date.now();
  const make = (id: string, title: string, age: number, done = false): Item => ({
    id,
    title,
    done,
    createdAt: now - age * 60_000,
  });
  return {
    todos: [
      make("seed-1", "Call the dentist", 60),
      make("seed-2", "Water the plants", 50),
      make("seed-3", "Renew the library books", 40),
      make("seed-4", "Book flights for the spring trip and check whether the hotel has a free cancellation window", 30),
      make("seed-5", "Reply to Sam", 20, true),
      make("seed-6", "Pay the electricity bill", 10, true),
    ],
    shopping: [make("shop-1", "Oat milk", 30), make("shop-2", "Coffee beans", 20), make("shop-3", "Lemons", 10)],
  };
}

export async function startServer(options: { port?: number; hostname?: string } = {}): Promise<TodoServer> {
  let data = seed();
  let log: LoggedWrite[] = [];
  let failures = 0;

  const record = (method: string, list: string, id: string, key: string | null, applied: boolean) =>
    void log.push({ seq: log.length + 1, method, list, id, key: key ?? undefined, applied });

  async function api(request: Request, [name, id]: string[]): Promise<Response> {
    if (!isList(name)) return json({ error: "No such list." }, 404);
    const items = data[name];
    const method = request.method;
    if (method === "GET" && id === undefined) return json([...items].sort((a, b) => a.createdAt - b.createdAt));
    if (method !== "POST" && method !== "PATCH" && method !== "DELETE") return json({ error: "Not allowed." }, 405);
    const key = request.headers.get("idempotency-key");
    if (failures > 0) {
      failures -= 1;
      return json({ error: "The server is having a bad day." }, 503);
    }
    if (method === "POST" && id === undefined) {
      const body = (await request.json().catch(() => null)) as Partial<Item> | null;
      if (typeof body?.id !== "string" || typeof body.title !== "string" || body.title.trim() === "")
        return json({ error: "An item needs an id and a title." }, 400);
      const existing = items.find((item) => item.id === body.id);
      record(method, name, body.id, key, existing === undefined);
      if (existing !== undefined) return json(existing);
      const item: Item = {
        id: body.id,
        title: body.title,
        done: body.done === true,
        createdAt: typeof body.createdAt === "number" ? body.createdAt : Date.now(),
      };
      items.push(item);
      return json(item, 201);
    }
    if (id === undefined) return json({ error: "Not allowed." }, 405);
    const index = items.findIndex((item) => item.id === id);
    if (method === "DELETE") {
      record(method, name, id, key, index !== -1);
      if (index !== -1) items.splice(index, 1);
      return new Response(null, { status: 204 });
    }
    const body = (await request.json().catch(() => null)) as Partial<Item> | null;
    if (index === -1) {
      record(method, name, id, key, false);
      return json({ error: "No such item." }, 404);
    }
    const item = items[index]!;
    const before = JSON.stringify(item);
    if (typeof body?.done === "boolean") item.done = body.done;
    if (typeof body?.title === "string" && body.title.trim() !== "") item.title = body.title;
    record(method, name, id, key, JSON.stringify(item) !== before);
    return json(item);
  }

  const server = Bun.serve({
    port: options.port ?? 0,
    hostname: options.hostname ?? "0.0.0.0",
    async fetch(request) {
      const url = new URL(request.url);
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] === "api") return api(request, parts.slice(1));
      if (url.pathname === "/dev/log") return json(log);
      if (url.pathname === "/dev/reset" && request.method === "POST") {
        data = seed();
        log = [];
        failures = 0;
        return json({ ok: true });
      }
      if (url.pathname === "/dev/fail" && request.method === "POST") {
        failures = Math.max(0, Number(url.searchParams.get("count") ?? 1) || 0);
        return json({ failing: failures });
      }
      return new Response("Not found", { status: 404 });
    },
  });
  return { url: `http://localhost:${server.port}`, stop: () => void server.stop(true) };
}

if (import.meta.main) {
  const server = await startServer({ port: Number(process.env.PORT ?? 8793) });
  console.log(`todo dev server on ${server.url}`);
}
