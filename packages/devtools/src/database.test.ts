import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { rawFixture } from "../../db/test/fixtures/turso";
import { databaseFromClient } from "../../db/src/database";
import { cell, createDatabaseInspector, sensitiveColumn } from "./database";
import { DATABASE_LIMITS, type DatabaseState } from "./databaseProtocol";

const REGISTRY = Symbol.for("flyck.db.devtools");
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete (globalThis as Record<symbol, unknown>)[REGISTRY];
});

async function open(rows = 3) {
  vi.stubGlobal("__DEV__", true);
  const db = databaseFromClient(rawFixture(), "/data/user/0/app/files/app.db");
  await db.exec(
    "CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, passwordHash TEXT, refresh_token TEXT, avatar BLOB, note TEXT)",
  );
  for (let id = 1; id <= rows; id++)
    await db.run(
      "INSERT INTO users VALUES (?, ?, ?, ?, ?, ?)",
      id,
      `user${id}@example.com`,
      "argon2-hunter2",
      "rt-hunter2",
      new Uint8Array([1, 2, 3]),
      id === 1 ? "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln" : "x".repeat(500),
    );
  return db;
}

/** An inspector and a way to wait for its next publish where loading has finished. */
function inspect() {
  let settle: (() => void) | undefined;
  const publish = vi.fn(() => {
    if (!inspector.state().loading) settle?.();
  });
  const inspector = createDatabaseInspector(publish);
  const settled = (run: () => void) =>
    new Promise<DatabaseState>((resolve) => {
      settle = () => resolve(inspector.state());
      run();
    });
  return { inspector, publish, settled };
}

describe("database inspector", () => {
  it("lists open databases by base name only, and says when none are open", async () => {
    const { inspector } = inspect();
    expect(inspector.state()).toEqual({ available: true, databases: [], loading: false });
    const db = await open();
    expect(inspector.state().databases).toEqual([{ id: expect.any(String), name: "app.db" }]);
    expect(JSON.stringify(inspector.state())).not.toContain("/data/user");
    db.close();
    expect(inspector.state().databases).toEqual([]);
  });

  it("reads tables only on refresh, and previews a bounded, redacted page", async () => {
    const db = await open(DATABASE_LIMITS.rows + 5);
    const { inspector, settled } = inspect();
    expect(inspector.state().databases[0]!.tables).toBeUndefined();
    const listed = await settled(() => inspector.run({ type: "database", action: "refresh" }));
    const id = listed.databases[0]!.id;
    expect(listed.databases[0]!.tables).toEqual([
      { name: "notes", kind: "table" },
      { name: "users", kind: "table" },
    ]);

    const page = await settled(() =>
      inspector.run({ type: "database", action: "preview", database: id, table: "users", offset: 0 }),
    );
    const preview = page.preview!;
    expect(preview.columns).toEqual(["id", "email", "passwordHash", "refresh_token", "avatar", "note"]);
    expect(preview.rows).toHaveLength(DATABASE_LIMITS.rows);
    expect(preview.more).toBe(true);
    expect(preview.rows[0]).toEqual([
      1,
      "user1@example.com",
      { redacted: "column" },
      { redacted: "column" },
      { blob: 3 },
      { redacted: "value" },
    ]);
    expect((preview.rows[1]![5] as string).length).toBe(DATABASE_LIMITS.text);
    const text = JSON.stringify(page);
    for (const secret of ["hunter2", "eyJ"]) expect(text).not.toContain(secret);

    const last = await settled(() =>
      inspector.run({ type: "database", action: "preview", database: id, table: "users", offset: 25 }),
    );
    expect(last.preview!.rows.map((row) => row[0])).toEqual([26, 27, 28, 29, 30]);
    expect(last.preview!.more).toBe(false);
    db.close();
  });

  it("refuses unknown tables and SQL without touching the data", async () => {
    const db = await open();
    const { inspector, settled } = inspect();
    const id = inspector.state().databases[0]!.id;
    const state = await settled(() =>
      inspector.run({ type: "database", action: "preview", database: id, table: "users; DROP TABLE users", offset: 0 }),
    );
    expect(state.error).toMatch(/read failed/);
    expect(state.error).not.toContain("DROP TABLE");
    expect(state.preview).toBeUndefined();
    expect(await db.query("SELECT count(*) AS n FROM users")).toEqual([{ n: 3 }]);
  });

  it("drops a preview of a closed database and rejects its stale id after a reopen", async () => {
    const db = await open();
    const { inspector, settled } = inspect();
    const id = inspector.state().databases[0]!.id;
    await settled(() =>
      inspector.run({ type: "database", action: "preview", database: id, table: "users", offset: 0 }),
    );
    db.close();
    expect(inspector.state().preview).toBeUndefined();
    expect(inspector.state().error).toMatch(/closed or was reopened/);
    const reopened = await open();
    expect(inspector.state().databases[0]!.id).not.toBe(id);
    inspector.run({ type: "database", action: "preview", database: id, table: "users", offset: 0 });
    expect(inspector.state()).toMatchObject({ loading: false, error: expect.stringMatching(/closed or was reopened/) });
    reopened.close();
  });

  it("re-reads the shown page on refresh, and keeps the newest answer when commands overlap", async () => {
    const db = await open();
    const { inspector, settled } = inspect();
    const id = inspector.state().databases[0]!.id;
    await settled(() =>
      inspector.run({ type: "database", action: "preview", database: id, table: "users", offset: 0 }),
    );
    await db.run("DELETE FROM users WHERE id = 1");
    expect(inspector.state().preview!.rows).toHaveLength(3);
    // Preview 1 starts, then clear supersedes it before its read finishes.
    inspector.run({ type: "database", action: "preview", database: id, table: "users", offset: 1 });
    inspector.run({ type: "database", action: "clear" });
    await new Promise((resolve) => setTimeout(() => resolve(undefined), 10));
    expect(inspector.state().preview).toBeUndefined();
    await settled(() =>
      inspector.run({ type: "database", action: "preview", database: id, table: "users", offset: 0 }),
    );
    const refreshed = await settled(() => inspector.run({ type: "database", action: "refresh" }));
    expect(refreshed.preview!.rows.map((row) => row[0])).toEqual([2, 3]);
    db.close();
  });

  it("gives up on a busy database after the time limit", async () => {
    const db = await open();
    const { inspector } = inspect();
    const id = inspector.state().databases[0]!.id;
    let release!: () => void;
    const busy = db.transaction(() => new Promise<void>((resolve) => (release = resolve)));
    vi.useFakeTimers();
    inspector.run({ type: "database", action: "preview", database: id, table: "users", offset: 0 });
    await vi.advanceTimersByTimeAsync(DATABASE_LIMITS.timeoutMs);
    expect(inspector.state()).toMatchObject({ loading: false, error: expect.stringMatching(/busy/) });
    vi.useRealTimers();
    release();
    await busy;
    db.close();
  });

  it("stops publishing and listening once disposed, even with a read in flight", async () => {
    const db = await open();
    const { inspector, publish } = inspect();
    const id = inspector.state().databases[0]!.id;
    inspector.run({ type: "database", action: "preview", database: id, table: "users", offset: 0 });
    inspector.dispose();
    inspector.dispose();
    publish.mockClear();
    await new Promise((resolve) => setTimeout(() => resolve(undefined), 10));
    db.close();
    inspector.run({ type: "database", action: "refresh" });
    expect(publish).not.toHaveBeenCalled();
    expect((globalThis as any)[REGISTRY].listeners.size).toBe(0);
  });

  it("reports no registry when another version owns the global", () => {
    (globalThis as any)[REGISTRY] = { version: 99, handles: new Map(), listeners: new Set() };
    const { inspector } = inspect();
    expect(inspector.state()).toMatchObject({ available: false, databases: [] });
    inspector.dispose();
  });
});

describe("redaction", () => {
  it("withholds columns whose name says secret, by whole word", () => {
    for (const name of [
      "pass",
      "OAuthToken",
      "password",
      "passwordHash",
      "refresh_token",
      "apiKey",
      "API_KEY",
      "sessionId",
      "otp",
      "pin",
    ])
      expect(sensitiveColumn(name), name).toBe(true);
    for (const name of ["author", "shipping", "title", "tokenizer_id", "keyboard", "email"])
      expect(sensitiveColumn(name), name).toBe(false);
  });

  it("bounds and classifies values", () => {
    expect(cell(null)).toBeNull();
    expect(cell(12n)).toBe("12");
    expect(cell(Number.NaN)).toBe("NaN");
    expect(cell(new ArrayBuffer(8))).toEqual({ blob: 8 });
    expect(cell('{"sessionToken":"private"}')).toEqual({ redacted: "value" });
    expect(cell("Bearer abc")).toEqual({ redacted: "value" });
    expect(cell("-----BEGIN RSA PRIVATE KEY-----\n…")).toEqual({ redacted: "value" });
    expect(cell({ toString: () => "secret" })).toEqual({ redacted: "value" });
  });
});
