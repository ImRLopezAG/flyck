import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { eventBase } from "./perf-size";

test("select the event revision and skip only known baseless events", () => {
  const pr = "a".repeat(40);
  const push = "b".repeat(40);
  const zero = "0".repeat(40);
  expect(eventBase("pull_request", pr, push)).toBe(pr);
  expect(eventBase("push", pr, push)).toBe(push);
  expect(eventBase("push", pr, zero)).toBeNull();
  expect(eventBase("workflow_dispatch", pr, push)).toBeNull();
  expect(eventBase("schedule")).toBeNull();
  expect(() => eventBase("pull_request", zero, push)).toThrow();
  expect(() => eventBase("push", pr)).toThrow();
  expect(() => eventBase("push", pr, "main")).toThrow();
});

test("size gate counts shared chunks, permits 5% growth and rejects incomplete builds", () => {
  const root = mkdtempSync(join(tmpdir(), "perf-size-"));
  const check = () =>
    spawnSync("bun", [join(import.meta.dirname, "perf-size.ts"), "base", "next"], { cwd: root, encoding: "utf8" });
  try {
    for (const build of ["base", "next"]) {
      for (const folder of ["entry", "kit", "cli"]) {
        mkdirSync(join(root, build, folder), { recursive: true });
        writeFileSync(join(root, build, folder, "index.js"), "x".repeat(25));
      }
      writeFileSync(join(root, build, "index.js"), "x".repeat(25));
    }
    writeFileSync(join(root, "next/index.d.ts"), "x".repeat(100));
    const chunk = join(root, "next/shared.js");
    writeFileSync(chunk, "12345");
    const pass = check();
    expect(pass.status).toBe(0);
    expect(JSON.parse(pass.stdout)).toMatchObject({ baselineBytes: 100, candidateBytes: 105 });
    writeFileSync(chunk, "123456");
    const fail = check();
    expect(fail.status).toBe(1);
    expect(JSON.parse(fail.stdout).regression).toBe(true);
    writeFileSync(chunk, "");
    expect(check().stderr).toContain("Invalid output");
    rmSync(join(root, "base/index.js"));
    expect(check().stderr).toContain("Missing");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
