import { expect, it, vi } from "vite-plus/test";
import { fixtureCounters, rawFixture } from "../test/fixtures/turso";
import { databaseFromClient } from "./database";

it("commits callback work and rolls back a rejected transaction", async () => {
  const db = databaseFromClient(rawFixture());
  await db.transaction(async (tx) => {
    await tx.run("INSERT INTO notes VALUES (?, ?)", 1, "saved");
  });
  await expect(
    db.transaction(async (tx) => {
      await tx.run("INSERT INTO notes VALUES (?, ?)", 2, "lost");
      throw new Error("abort");
    }),
  ).rejects.toThrow("abort");
  expect(await db.query("SELECT * FROM notes")).toEqual([{ id: 1, title: "saved" }]);
});

it("returns named rows and positional duplicate columns", async () => {
  const db = databaseFromClient(rawFixture());
  expect(await db.query("SELECT ? AS id, ? AS title", [1, "one"])).toEqual([{ id: 1, title: "one" }]);
  expect(await db.query("SELECT 1 AS id, 2 AS id", [], "array")).toEqual([[1, 2]]);
});

it("reads unique-column array rows in one bulk call, in column order", async () => {
  const db = databaseFromClient(rawFixture());
  await db.run("INSERT INTO notes VALUES (1, 'one'), (2, 'two'), (3, 'three')");
  const before = fixtureCounters();
  expect(await db.query("SELECT title, id FROM notes WHERE id > ? ORDER BY id", [1], "array")).toEqual([
    ["two", 2],
    ["three", 3],
  ]);
  const after = fixtureCounters();
  expect(after.bulkReads - before.bulkReads).toBe(1);
  expect(after.steppedRows - before.steppedRows).toBe(0);
});

it("steps rows with duplicate column names so none collapse", async () => {
  const db = databaseFromClient(rawFixture());
  const before = fixtureCounters();
  expect(await db.query("SELECT 1 AS id, 2 AS id", [], "array")).toEqual([[1, 2]]);
  expect(fixtureCounters().bulkReads - before.bulkReads).toBe(0);
});

it("serializes writes outside a transaction until its callback finishes", async () => {
  const db = databaseFromClient(rawFixture());
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tx = db.transaction(async (scoped) => {
    await scoped.run("INSERT INTO notes VALUES (1, 'transaction')");
    await gate;
    throw new Error("abort");
  });
  const write = db.run("INSERT INTO notes VALUES (2, 'outside')");
  release();
  await expect(tx).rejects.toThrow("abort");
  await write;
  expect(await db.query("SELECT id FROM notes")).toEqual([{ id: 2 }]);
});

it("reports sync progress, failures and recovery", async () => {
  const native = rawFixture();
  let release!: () => void;
  native.push = () =>
    new Promise<void>((resolve) => {
      release = resolve;
    });
  const db = databaseFromClient(native);
  const pushing = db.push();
  await vi.waitFor(() => expect(db.syncStatus.pushing).toBe(true));
  release();
  await pushing;
  expect(db.syncStatus).toMatchObject({ pushing: false, pulling: false, lastSyncedAt: expect.any(Number) });
  native.pull = async () => {
    throw new Error("offline");
  };
  await expect(db.pull()).rejects.toThrow("offline");
  expect(db.syncStatus.error).toBeInstanceOf(Error);
  expect(db.syncStatus.pulling).toBe(false);
  native.pull = async () => true;
  expect(await db.pull()).toBe(true);
  expect(db.syncStatus.error).toBeUndefined();
});

const ids = async (db: ReturnType<typeof databaseFromClient>) =>
  (await db.query<{ id: number }>("SELECT id FROM notes ORDER BY id")).map((row) => row.id);

it("keeps a concurrent sibling's rollback when the other sibling commits first", async () => {
  const db = databaseFromClient(rawFixture());
  await db.transaction(async (parent) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = parent.transaction(async (child) => {
      await child.run("INSERT INTO notes VALUES (1, 'child 1')");
      await gate;
    });
    const second = parent.transaction(async (child) => {
      await child.run("INSERT INTO notes VALUES (2, 'child 2')");
      await gate;
      throw new Error("rollback child");
    });
    release();
    await first;
    await expect(second).rejects.toThrow("rollback child");
  });
  expect(await ids(db)).toEqual([1]);
});

it("rolls back each nesting level on its own and keeps the levels above", async () => {
  for (const failing of [1, 2, 3]) {
    const db = databaseFromClient(rawFixture());
    const level = async (tx: ReturnType<typeof databaseFromClient>, depth: number): Promise<void> => {
      await tx.run("INSERT INTO notes VALUES (?, ?)", depth, `level ${depth}`);
      if (depth < 3) {
        const nested = tx.transaction((inner) => level(inner, depth + 1));
        if (depth + 1 === failing) await expect(nested).rejects.toThrow(`fail ${failing}`);
        else await nested;
      }
      if (depth === failing) throw new Error(`fail ${failing}`);
    };
    const outer = db.transaction((tx) => level(tx, 0));
    await outer;
    expect(await ids(db)).toEqual([0, 1, 2, 3].filter((id) => id < failing));
  }
});

it("discards committed children when the parent rolls back", async () => {
  const db = databaseFromClient(rawFixture());
  await expect(
    db.transaction(async (parent) => {
      await parent.transaction(async (child) => {
        await child.run("INSERT INTO notes VALUES (1, 'child')");
        await child.transaction((grandchild) => grandchild.run("INSERT INTO notes VALUES (2, 'grandchild')"));
      });
      throw new Error("parent");
    }),
  ).rejects.toThrow("parent");
  expect(await ids(db)).toEqual([]);
});

it("rejects outer-database use inside a transaction callback instead of deadlocking", async () => {
  const db = databaseFromClient(rawFixture());
  await expect(
    db.transaction(async () => {
      await db.run("INSERT INTO notes VALUES (?, ?)", 1, "outer");
    }),
  ).rejects.toThrow(/outer database/);
  // The connection is still usable afterwards.
  expect(await db.query("SELECT * FROM notes")).toEqual([]);
});
