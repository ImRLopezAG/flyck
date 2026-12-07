import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { expect, test } from "vite-plus/test";

test("all published augmentation headers and option declarations merge without collisions", () => {
  const result = spawnSync("bunx", ["tsc", "--noEmit", "--skipLibCheck", "false", "--pretty", "false"], {
    cwd: new URL("..", import.meta.url),
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  expect(result.status).not.toBeNull();
  if (result.status !== 0) expect(result.stdout, result.stderr).toMatch(/error TS\d+:/);
  // Upstream native/runtime declarations conflict with DOM declarations. This check
  // specifically owns declaration merging; the ordinary typecheck owns app usage.
  const collisions = result.stdout.split("\n").filter((line) => /error TS(2428|2717|2687):/.test(line));
  expect(collisions).toEqual([]);
}, 30000);

test("two fixture packages claiming the same route option fail the compiler", () => {
  // Stay under this package so router-core resolves to the same copy as the app.
  const root = mkdtempSync(join(import.meta.dirname, "collision-"));
  try {
    for (const name of ["a", "b"]) {
      writeFileSync(
        join(root, `route-option-${name}.ts`),
        readFileSync(new URL(`../fixtures/route-option-${name}/index.ts`, import.meta.url)),
      );
    }
    const config = (files: string[]) =>
      writeFileSync(
        join(root, "tsconfig.json"),
        JSON.stringify({
          compilerOptions: {
            noEmit: true,
            strict: true,
            skipLibCheck: true,
            module: "Preserve",
            moduleResolution: "Bundler",
            target: "ES2023",
            types: [],
          },
          files,
        }),
      );
    const compile = () =>
      spawnSync("bunx", ["tsc", "-p", join(root, "tsconfig.json"), "--pretty", "false"], { encoding: "utf8" });
    config(["route-option-a.ts"]);
    expect(compile().status).toBe(0);
    config(["route-option-a.ts", "route-option-b.ts"]);
    const result = compile();
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("TS2717");
    expect(result.stdout).toContain("fixtureRouteOption");
    expect(result.stdout).toContain("route-option-b.ts");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30000);
