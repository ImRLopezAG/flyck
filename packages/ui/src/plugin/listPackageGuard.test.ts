import { rolldown, type InputOptions, type Plugin } from "rolldown";
import { describe, expect, test, vi } from "vite-plus/test";
import { listPackageGuard } from "./listPackageGuard";

const LIST = "/app/node_modules/@flyck/ui/dist/List.js";

/** A two-module app: an entry that may use @flyck/ui's List module. */
function app(entry: string): Plugin {
  const files: Record<string, string> = {
    "/app/src/entry.js": entry,
    // Like the real module: top-level calls the bundler keeps even when no export is used.
    [LIST]:
      "const Row = globalThis.createContext(undefined);\n" +
      "const anyType = new Proxy({}, { get: () => 1 });\n" +
      "export function List() { return globalThis.render('list', Row, anyType); }\n" +
      "export function SectionList() { return List(); }",
    "/app/ui/index.js": `export * from "${LIST}";\nexport function Button() { return globalThis.render('button'); }`,
  };
  return {
    name: "fixture",
    resolveId: (source) =>
      source === "list" ? LIST : source === "ui" ? "/app/ui/index.js" : source in files ? source : null,
    load: (id) => files[id] ?? null,
  };
}

async function build(entry: string, installed: boolean, treeshake = true) {
  const bundle = await rolldown({
    input: "/app/src/entry.js",
    treeshake,
    plugins: [app(entry), listPackageGuard("/app", installed)],
  });
  return bundle.generate({ format: "esm" });
}

describe("@flyck/list guard", () => {
  test("a bundle that renders List fails without @flyck/list, naming the fix", async () => {
    await expect(build("import { List } from 'list'; List();", false)).rejects.toThrow(/bunx flyck add list/);
  });

  test("the same bundle builds when @flyck/list is installed", async () => {
    await expect(build("import { List } from 'list'; List();", true)).resolves.toBeDefined();
  });

  test("SectionList counts as rendering List", async () => {
    await expect(build("import { SectionList } from 'list'; SectionList();", false)).rejects.toThrow(
      /bunx flyck add list/,
    );
  });

  test("an app that imports other @flyck/ui components builds without @flyck/list", async () => {
    await expect(build("import { Button } from 'ui'; Button();", false)).resolves.toBeDefined();
  });

  test("a bundle without tree-shaking, as in development, builds without @flyck/list", async () => {
    await expect(build("import { Button } from 'ui'; Button();", false, false)).resolves.toBeDefined();
  });

  test("the dev server's HMR bundles skip the check", () => {
    const guard = listPackageGuard("/app", false);
    const options = guard.options as (input: InputOptions) => void;
    const error = vi.fn();
    options({ experimental: { devMode: { lazy: false } } });
    const bundle = { "app.js": { type: "chunk", modules: { [LIST]: { renderedExports: ["List"] } } } };
    (guard.generateBundle as (this: unknown, o: unknown, b: unknown) => void).call({ error }, {}, bundle);
    expect(error).not.toHaveBeenCalled();
  });

  test("an app that never renders List builds without @flyck/list", async () => {
    await expect(build("import { List } from 'list'; globalThis.x = 1;", false)).resolves.toBeDefined();
  });
});
