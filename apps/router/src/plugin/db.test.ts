import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";
import { bundleMigrations } from "./db";

it("bundles rc generated migration folders in order, splitting only breakpoints", async () => {
  const root = await mkdtemp(join(tmpdir(), "nitro-migrations-"));
  try {
    await mkdir(join(root, "20261204000001_second"));
    await mkdir(join(root, "20261204000000_first"));
    await writeFile(
      join(root, "20261204000000_first/migration.sql"),
      "CREATE TABLE notes (id);\n--> statement-breakpoint\nINSERT INTO notes VALUES (1);",
    );
    await writeFile(join(root, "20261204000001_second/migration.sql"), "ALTER TABLE notes ADD title TEXT;");
    const migrations = await bundleMigrations(root);
    expect(migrations.map((m) => m.name)).toEqual(["20261204000000_first", "20261204000001_second"]);
    expect(migrations[0]!.sql).toHaveLength(2);
    expect(migrations[0]!.hash).toMatch(/^[a-f0-9]{64}$/);
  } finally {
    await rm(root, { recursive: true });
  }
});
