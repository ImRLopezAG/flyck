import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";

const cli = join(import.meta.dirname, "index.ts");
const fixture = join(import.meta.dirname, "__fixtures__/template");
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-cli-public-"));
  cpSync(fixture, root, { recursive: true });
  rmSync(join(root, "public"), { recursive: true, force: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "fixture", dependencies: {} }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const flyck = (command: string) => spawnSync("bun", [cli, command], { cwd: root, encoding: "utf8" });

test("doctor fails on an app without public/, saying to create it", () => {
  const run = flyck("doctor");
  expect(run.status).toBe(1);
  expect(run.stdout).toMatch(/has no public\/ folder.*Create it/);
}, 60_000);

test("setup creates public/ and doctor then passes the check", () => {
  const setup = flyck("setup");
  expect(setup.status, setup.stderr).toBe(0);
  expect(setup.stdout).toContain("public/.gitkeep");
  expect(existsSync(join(root, "public/.gitkeep"))).toBe(true);
  expect(flyck("doctor").stdout).not.toMatch(/has no public\/ folder/);
}, 60_000);
