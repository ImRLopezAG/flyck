import { expect, it, vi } from "vite-plus/test";
import { rawFixture } from "../test/fixtures/turso";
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
