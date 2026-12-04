import { describe, expect, it } from "nitro-ui-harness";
import { turso } from "nitro-router/db";

describe("offline database", () => {
  it("creates, writes, queries and reopens a local database without fetch", async () => {
    const scope = globalThis as unknown as { fetch?: unknown };
    const previous = scope.fetch;
    let requests = 0;
    scope.fetch = () => {
      requests++;
      throw new Error("Local database attempted HTTP");
    };
    try {
      const path = `offline-${Date.now()}.db`;
      const db = await turso({ path });
      await db.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT)");
      await db.run("INSERT INTO notes VALUES (?, ?)", 1, "offline");
      expect(await db.get("SELECT title FROM notes WHERE id = ?", 1)).toEqual({ title: "offline" });
      db.close();
      const reopened = await turso({ path });
      expect(await reopened.get("SELECT title FROM notes")).toEqual({ title: "offline" });
      reopened.close();
      expect(requests).toBe(0);
    } finally {
      scope.fetch = previous;
    }
  });
});
