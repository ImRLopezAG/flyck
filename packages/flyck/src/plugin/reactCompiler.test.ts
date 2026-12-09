import { describe, expect, test } from "vite-plus/test";
import { parseOptions } from "./options";
import { NO_MEMO, reactCompilerPlugin } from "./reactCompiler";

const root = "/app";
const src = "/app/src";
type Transform = (code: string, id: string) => { code: string } | null;
const run = (plugin: ReturnType<typeof reactCompilerPlugin>, id: string) =>
  (plugin!.transform as unknown as Transform)("export const a = 1;", id)?.code;

describe("reactCompiler option", () => {
  test("is on by default and adds no plugin", () => {
    expect(parseOptions({}).reactCompiler).toBeUndefined();
    expect(reactCompilerPlugin(root, src, undefined)).toBeUndefined();
    expect(reactCompilerPlugin(root, src, true)).toBeUndefined();
  });

  test("false opts every app file out, but never node_modules", () => {
    const plugin = reactCompilerPlugin(root, src, false);
    expect(run(plugin, "/app/src/routes/index.tsx")).toBe(`${NO_MEMO}export const a = 1;`);
    expect(run(plugin, "/app/__tests__/a.harness.tsx")).toBe(`${NO_MEMO}export const a = 1;`);
    expect(run(plugin, "/app/node_modules/x/index.js")).toBeUndefined();
    expect(run(plugin, "/elsewhere/a.ts")).toBeUndefined();
  });

  test("exclude opts out only the listed paths, relative to srcDirectory", () => {
    const plugin = reactCompilerPlugin(root, src, { exclude: ["legacy", "chat/rows.tsx"] });
    expect(run(plugin, "/app/src/legacy/old.tsx")).toBe(`${NO_MEMO}export const a = 1;`);
    expect(run(plugin, "/app/src/chat/rows.tsx")).toBe(`${NO_MEMO}export const a = 1;`);
    expect(run(plugin, "/app/src/chat/controller.ts")).toBeUndefined();
    expect(run(plugin, "/app/src/legacyish.tsx")).toBeUndefined();
  });

  test("rejects anything else", () => {
    expect(() => parseOptions({ reactCompiler: "yes" })).toThrow(/reactCompiler/);
    expect(() => parseOptions({ reactCompiler: { exclude: [1] } })).toThrow(/reactCompiler/);
    expect(() => parseOptions({ reactCompiler: { target: "19" } })).toThrow(/reactCompiler/);
    expect(parseOptions({ reactCompiler: { exclude: ["a"] } }).reactCompiler).toEqual({ exclude: ["a"] });
  });
});
