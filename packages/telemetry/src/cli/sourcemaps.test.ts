import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { originalPositionFor, TraceMap } from "@jridgewell/trace-mapping";
import { expect, it } from "vite-plus/test";
import { runSourcemaps } from "./sourcemaps";

// The shape Nitro UI's Release build writes: line 1, columns are bytecode offsets, mapped straight
// to the original sources with their content. Offset 40 ("AAAA" after "wC") is src/app.ts:3:2.
const composedMap = JSON.stringify({
  version: 3,
  file: "main.hbc",
  sources: ["src/app.ts"],
  sourcesContent: ["const a = 1;\nconst b = 2;\n  throw Error('original');\n"],
  names: [],
  mappings: "AAAA,wCAEE",
  x_hermes_function_offsets: { "0": [0] },
});

function upload(argv: string[]) {
  let uploaded: { args: string[]; files: Record<string, string> } | undefined;
  runSourcemaps(argv, (args) => {
    const directory = args.at(-1)!;
    const read = (name: string) => readFileSync(join(directory, name), "utf8");
    uploaded = { args, files: { "main.hbc": read("main.hbc"), "main.hbc.map": read("main.hbc.map") } };
  });
  if (uploaded === undefined) throw new Error("nothing uploaded");
  return uploaded;
}

it("refuses to upload incomplete input before invoking the uploader", () => {
  const calls: string[][] = [];
  expect(() =>
    runSourcemaps(["upload", "--release", "test", "--bundle", "missing.hbc"], (args) => {
      calls.push(args);
    }),
  ).toThrow("Missing upload input");
  expect(calls).toEqual([]);
});

it("uploads the composed Release map, which resolves a bytecode frame to its original source", () => {
  const root = mkdtempSync(join(tmpdir(), "telemetry-upload-"));
  const bundle = join(root, "main.hbc");
  try {
    writeFileSync(bundle, "binary bytecode");
    writeFileSync(bundle + ".map", composedMap);
    const { args, files } = upload(["upload", "--release", "test@1", "--dist", "ios-1", "--bundle", bundle]);
    expect(files["main.hbc"]).toBe("//# sourceMappingURL=main.hbc.map\n");
    expect(args).toEqual(expect.arrayContaining(["--dist", "ios-1", "--no-rewrite", "--ext", "hbc", "--ext", "map"]));
    // A Hermes Release frame is app:///main.hbc:1:<bytecode offset>.
    const map = new TraceMap(files["main.hbc.map"]!);
    expect(map.file).toBe("main.hbc");
    expect(originalPositionFor(map, { line: 1, column: 40 })).toMatchObject({
      source: "src/app.ts",
      line: 3,
      column: 2,
    });
    expect(map.sourcesContent?.[0]).toContain("throw Error('original')");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("reads each bundle's map from --map, where native builds write it", () => {
  const root = mkdtempSync(join(tmpdir(), "telemetry-upload-"));
  try {
    mkdirSync(join(root, "derived"));
    const bundle = join(root, "main.hbc");
    const map = join(root, "derived", "main.hbc.map");
    writeFileSync(bundle, "binary bytecode");
    writeFileSync(map, composedMap);
    const { files } = upload(["upload", "--release", "test", "--bundle", bundle, "--map", map]);
    expect(JSON.parse(files["main.hbc.map"]!).sources).toEqual(["src/app.ts"]);
    expect(() =>
      runSourcemaps(["upload", "--release", "test", "--bundle", bundle, "--map", map, "--map", map]),
    ).toThrow("one --map per --bundle");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("names the missing map instead of uploading without it", () => {
  const root = mkdtempSync(join(tmpdir(), "telemetry-upload-"));
  try {
    const bundle = join(root, "main.hbc");
    writeFileSync(bundle, "binary bytecode");
    expect(() =>
      runSourcemaps(["upload", "--release", "test", "--bundle", bundle], () => {
        throw new Error("unexpected upload");
      }),
    ).toThrow(`Missing source map ${bundle}.map`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("rejects colliding artifact names before upload", () => {
  expect(() =>
    runSourcemaps(["upload", "--release", "test", "--bundle", "ios/main.hbc", "--bundle", "android/main.hbc"], () => {
      throw new Error("unexpected upload");
    }),
  ).toThrow("filenames must be unique");
});
