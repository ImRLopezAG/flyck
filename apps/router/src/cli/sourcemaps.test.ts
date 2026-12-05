import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vite-plus/test";
import { composeHermesMap, runSourcemaps } from "./sourcemaps";
it("composes bytecode and JavaScript maps back to original sources", () => {
  const map = JSON.parse(
    composeHermesMap(
      JSON.stringify({ version: 3, sources: ["main.js"], names: [], mappings: "AAAA", file: "main.hbc" }),
      JSON.stringify({
        version: 3,
        sources: ["src/app.ts"],
        sourcesContent: ["throw Error('test')"],
        names: [],
        mappings: "AAAA",
        file: "main.js",
      }),
    ),
  );
  expect(map.sources).toEqual(["src/app.ts"]);
  expect(map.sourcesContent).toEqual(["throw Error('test')"]);
});
it("refuses to upload incomplete input before invoking the uploader", () => {
  const calls: string[][] = [];
  expect(() =>
    runSourcemaps(["upload", "--release", "test", "--bundle", "missing.hbc"], (args) => {
      calls.push(args);
    }),
  ).toThrow("Missing upload input");
  expect(calls).toEqual([]);
});

it("uploads retained JavaScript with its composed map rather than bytecode", () => {
  const root = mkdtempSync(join(tmpdir(), "telemetry-upload-"));
  const bundle = join(root, "main.hbc");
  try {
    writeFileSync(bundle, "binary bytecode");
    writeFileSync(bundle + ".js", "throw Error('original');");
    const map = JSON.stringify({ version: 3, sources: ["main.js"], names: [], mappings: "AAAA" });
    writeFileSync(bundle + ".hbc.map", map);
    writeFileSync(bundle + ".js.map", map);
    let uploaded = false;
    runSourcemaps(["upload", "--release", "test@1", "--bundle", bundle], (args) => {
      const directory = args.at(-1)!;
      expect(readFileSync(join(directory, "main.hbc"), "utf8")).toBe("throw Error('original');");
      expect(JSON.parse(readFileSync(join(directory, "main.hbc.map"), "utf8")).sources).toEqual(["main.js"]);
      uploaded = true;
    });
    expect(uploaded).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
