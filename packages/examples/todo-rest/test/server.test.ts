/// <reference types="bun" />
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { startServer, type Item, type LoggedWrite, type TodoServer } from "../server/index";

let server: TodoServer;
const call = (path: string, init?: RequestInit) => fetch(`${server.url}${path}`, init);
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  call(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  server = await startServer({ port: 0 });
});
afterAll(() => server.stop());
beforeEach(async () => void (await call("/dev/reset", { method: "POST" })));

describe("todo dev server", () => {
  it("lists the seed todos oldest first", async () => {
    const items = (await (await call("/api/todos")).json()) as Item[];
    expect(items.length).toBeGreaterThanOrEqual(6);
    expect(items.map((item) => item.createdAt)).toEqual(items.map((item) => item.createdAt).sort((a, b) => a - b));
    expect(items.filter((item) => item.done)).toHaveLength(2);
  });

  it("adds an item once however often the same create arrives", async () => {
    const body = { id: "x1", title: "Buy stamps", createdAt: 5 };
    expect((await post("/api/todos", body, { "idempotency-key": "k1" })).status).toBe(201);
    expect((await post("/api/todos", body, { "idempotency-key": "k1" })).status).toBe(200);
    const items = (await (await call("/api/todos")).json()) as Item[];
    expect(items.filter((item) => item.id === "x1")).toHaveLength(1);
    const log = (await (await call("/dev/log")).json()) as LoggedWrite[];
    expect(log.map((write) => [write.method, write.id, write.applied])).toEqual([
      ["POST", "x1", true],
      ["POST", "x1", false],
    ]);
    expect(log[0]?.key).toBe("k1");
  });

  it("rejects an item with no title", async () => {
    expect((await post("/api/todos", { id: "x2", title: "  " })).status).toBe(400);
  });

  it("changes and removes items, and removing twice is fine", async () => {
    const patch = await call("/api/todos/seed-1", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ done: true }),
    });
    expect(((await patch.json()) as Item).done).toBe(true);
    expect((await call("/api/todos/seed-1", { method: "DELETE" })).status).toBe(204);
    expect((await call("/api/todos/seed-1", { method: "DELETE" })).status).toBe(204);
    const items = (await (await call("/api/todos")).json()) as Item[];
    expect(items.some((item) => item.id === "seed-1")).toBe(false);
  });

  it("keeps two lists apart", async () => {
    await post("/api/shopping", { id: "s9", title: "Bread" });
    const todos = (await (await call("/api/todos")).json()) as Item[];
    const shopping = (await (await call("/api/shopping")).json()) as Item[];
    expect(todos.some((item) => item.id === "s9")).toBe(false);
    expect(shopping.some((item) => item.id === "s9")).toBe(true);
    expect((await call("/api/nope")).status).toBe(404);
  });

  it("fails the next writes on request, then recovers", async () => {
    await call("/dev/fail?count=2", { method: "POST" });
    expect((await post("/api/todos", { id: "f1", title: "One" })).status).toBe(503);
    expect((await post("/api/todos", { id: "f1", title: "One" })).status).toBe(503);
    expect((await post("/api/todos", { id: "f1", title: "One" })).status).toBe(201);
    expect((await call("/api/todos")).status).toBe(200);
  });
});
