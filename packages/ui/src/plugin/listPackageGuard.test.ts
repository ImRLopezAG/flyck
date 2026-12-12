import { rolldown, type Plugin } from "rolldown";
import { describe, expect, test } from "vite-plus/test";
import { listPackageGuard } from "./listPackageGuard";

const LIST = "/app/node_modules/@flyck/ui/dist/List.js";

/** A two-module app: an entry that may use @flyck/ui's List module. */
function app(entry: string): Plugin {
  const files: Record<string, string> = {
    "/app/src/entry.js": entry,
    [LIST]: "export function List() { return globalThis.render('list'); }",
  };
  return {
    name: "fixture",
    resolveId: (source) => (source === "list" ? LIST : source in files ? source : null),
    load: (id) => files[id] ?? null,
  };
}

async function build(entry: string, installed: boolean) {
  const bundle = await rolldown({
    input: "/app/src/entry.js",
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

  test("an app that never renders List builds without @flyck/list", async () => {
    await expect(build("import { List } from 'list'; globalThis.x = 1;", false)).resolves.toBeDefined();
  });
});
