import { join } from "node:path";
import { rolldown } from "rolldown";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { observePerf, resetPerf, type PerfSample } from "flyck/kit";
import { rawFixture } from "../../db/test/fixtures/turso";
import { databaseFromClient } from "../../db/src/database";

beforeEach(() => resetPerf());
afterEach(() => {
  resetPerf();
  vi.unstubAllGlobals();
});

const queries = (samples: PerfSample[]) => samples.flatMap((sample) => (sample.kind === "query" ? [sample] : []));

it("reports each operation's kind, outcome, wait and rows, never SQL or values", async () => {
  vi.stubGlobal("__DEV__", true);
  const samples: PerfSample[] = [];
  const stop = observePerf((sample) => samples.push(sample));
  const db = databaseFromClient(rawFixture());
  await db.run("INSERT INTO notes VALUES (?, ?)", 7, "alice@example.com secret note");
  expect(await db.query("SELECT * FROM notes WHERE title LIKE ?", ["%secret%"])).toHaveLength(1);
  await expect(db.exec("THIS IS NOT SQL password=hunter2")).rejects.toThrow();
  await expect(
    db.transaction(async (tx) => {
      await tx.run("DELETE FROM notes");
      throw new Error("rolled back");
    }),
  ).rejects.toThrow("rolled back");
  // A callback that uses the outer database is refused; that unsuccessful end is reported too.
  await expect(db.transaction(() => db.query("SELECT 1"))).rejects.toThrow("deadlock");
  stop();

  expect(queries(samples).map(({ operation, outcome, rows }) => [operation, outcome, rows])).toEqual([
    ["run", "ok", undefined],
    ["query", "ok", 1],
    ["exec", "error", undefined],
    ["run", "ok", undefined],
    ["transaction", "error", undefined],
    ["query", "error", undefined],
    ["transaction", "error", undefined],
  ]);
  for (const sample of queries(samples)) {
    expect(sample.durationMs).toBeGreaterThanOrEqual(sample.waitMs);
    expect(sample.waitMs).toBeGreaterThanOrEqual(0);
  }
  const text = JSON.stringify(samples);
  for (const secret of ["SELECT", "INSERT", "notes", "alice", "secret", "hunter2", "%"])
    expect(text).not.toContain(secret);
});

it("does not time operations without an observer or in release builds", async () => {
  const samples: PerfSample[] = [];
  vi.stubGlobal("__DEV__", false);
  const release = observePerf((sample) => samples.push(sample));
  const db = databaseFromClient(rawFixture());
  await db.query("SELECT 1 AS one");
  release();
  vi.stubGlobal("__DEV__", true);
  await db.query("SELECT 1 AS one");
  expect(samples).toEqual([]);
});

it("drops the profiler from a release bundle", async () => {
  const bundle = async (dev: boolean) => {
    const build = await rolldown({
      input: join(import.meta.dirname, "../../db/src/database.ts"),
      platform: "neutral",
      external: (id) => !id.startsWith(".") && !id.startsWith("/"),
      transform: { define: { __DEV__: String(dev) } },
      logLevel: "silent",
    });
    const { output } = await build.generate({ format: "esm" });
    await build.close();
    return output.map((chunk) => (chunk.type === "chunk" ? chunk.code : "")).join("\n");
  };
  const release = await bundle(false);
  const development = await bundle(true);
  expect(development).toContain("recordPerf");
  for (const marker of ["recordPerf", "perfActive", "perfNow", "waitMs"]) expect(release).not.toContain(marker);
});
