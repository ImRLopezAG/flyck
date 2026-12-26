import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vite-plus/test";
import { parseJsonc, readCompilerOptionKeys, readTsconfigPaths } from "./tsconfigPaths";

describe("unterminated block comment", () => {
  let root: string | undefined;
  afterEach(() => {
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
    root = undefined;
  });

  test("parseJsonc throws, naming the file", () => {
    expect(() => parseJsonc('{"a": 1} /* open', "/app/tsconfig.json")).toThrow(
      /\/app\/tsconfig\.json: the \/\* comment at offset 9 is never closed/,
    );
  });

  test("a closed comment still parses", () => {
    expect(parseJsonc('{"a": 1 /* ok */}')).toEqual({ a: 1 });
  });

  test("readTsconfigPaths surfaces the file path", () => {
    root = mkdtempSync(join(tmpdir(), "flyck-tsconfig-"));
    const file = join(root, "tsconfig.json");
    writeFileSync(file, '{"compilerOptions": {} /* open');
    expect(() => readTsconfigPaths(root!)).toThrow(`${file}: the /* comment`);
    // The setup planner leaves a file it can't parse alone.
    expect(readCompilerOptionKeys(root)).toBeUndefined();
  });
});

describe("extends", () => {
  let root: string | undefined;
  afterEach(() => {
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
    root = undefined;
  });

  const write = (files: Record<string, unknown>) => {
    root = mkdtempSync(join(tmpdir(), "flyck-tsconfig-"));
    for (const [name, value] of Object.entries(files)) writeFileSync(join(root, name), JSON.stringify(value));
    return root;
  };

  test("a base shared by two parents still applies to the later parent", () => {
    // TypeScript's own parser gives `./base/*` here: `right` inherits base's paths and, as the
    // later parent, overrides `left`.
    const app = write({
      "base.json": { compilerOptions: { paths: { "@/*": ["./base/*"] } } },
      "left.json": { extends: "./base.json", compilerOptions: { paths: { "@/*": ["./left/*"] } } },
      "right.json": { extends: "./base.json" },
      "tsconfig.json": { extends: ["./left.json", "./right.json"] },
    });
    expect(readTsconfigPaths(app).map((pattern) => pattern.targets)).toEqual([[join(app, "base", "*")]]);
  });

  test("an extends cycle still terminates", () => {
    const app = write({
      "a.json": { extends: "./tsconfig.json", compilerOptions: { paths: { "@/*": ["./a/*"] } } },
      "tsconfig.json": { extends: "./a.json" },
    });
    expect(readTsconfigPaths(app).map((pattern) => pattern.targets)).toEqual([[join(app, "a", "*")]]);
  });
});
