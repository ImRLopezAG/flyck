import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");
const { items } = JSON.parse(read("registry.json"));
const components =
  "avatar badge button calendar card data-table dialog field input label select separator sheet sidebar switch toast".split(
    " ",
  );

void test("every item installs exactly its local imports, pinned to one source tree", () => {
  const names = [];
  for (const engine of ["tailwind", "stylex"]) {
    for (const name of components) {
      const id = name + "-" + engine;
      names.push(id);
      const item = items.find((entry) => entry.name === id);
      assert.equal(item.type, "registry:item");
      assert.equal(item.registryDependencies, undefined);
      assert.equal(item.dependencies, undefined);
      const files = new Map(item.files.map((file) => [file.target, file]));
      const visited = new Set();
      function visit(module) {
        if (visited.has(module)) return;
        visited.add(module);
        const path = "src/components/ui/" + module;
        const file = files.get(path + ".tsx") ?? files.get(path + ".ts");
        assert.ok(file, id + " missing " + module);
        assert.equal(file.type, "registry:file");
        assert.equal(
          file.path,
          "registry/" + (module === "layout" ? engine : "native") + "/" + file.target.split("/").at(-1),
        );
        for (const [, dependency] of read(file.path).matchAll(/from ["']\.\/([^"']+)["']/g)) visit(dependency);
      }
      visit(name);
      assert.equal(item.files.length, visited.size, id);
    }
  }
  assert.deepEqual(items.map((item) => item.name).sort(), names.sort());
});
