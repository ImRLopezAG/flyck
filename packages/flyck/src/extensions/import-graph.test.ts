import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

const check = new URL("../../scripts/check-import-graph.mjs", import.meta.url).pathname;
it("rejects static, dynamic and re-export feature edges and allows erased type imports", () => {
  const root = mkdtempSync(join(tmpdir(), "flyck-import-graph-"));
  try {
    mkdirSync(join(root, "router"));
    const file = join(root, "router", "fixture.ts");
    for (const source of [
      'import { gate } from "../auth/gate"; gate();',
      'export * from "../flags/registry";',
      'export const load = () => import("../permissions/runtime");',
      'import "@flyck/auth/register";',
    ]) {
      writeFileSync(file, source);
      const result = spawnSync("bun", [check, root], { encoding: "utf8" });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("router/fixture.ts ->");
    }
    writeFileSync(file, 'import type { Auth } from "../auth/types"; export type Session = Auth;');
    expect(execFileSync("bun", [check, root], { encoding: "utf8" })).toContain("no unapproved");
  } finally {
    rmSync(root, { recursive: true });
  }
});

it("finds no core file importing ui, activity or another feature in the source tree", () => {
  expect(execFileSync("bun", [check], { encoding: "utf8" })).toContain("no unapproved");
});
