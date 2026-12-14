import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");
const { items } = JSON.parse(read("registry.json"));
const starter = JSON.parse(read("packages/create-flyck/template/package.json")).dependencies;
const components =
  "accordion alert alert-dialog aspect-ratio avatar badge breadcrumb button button-group calendar card carousel chart checkbox collapsible combobox command context-menu data-table date-picker dialog direction drawer dropdown-menu empty field hover-card input input-group input-otp item kbd label menubar native-select navigation-menu pagination popover progress radio-group resizable scroll-area select separator sheet sidebar skeleton slider sonner spinner switch table tabs textarea toast toggle toggle-group tooltip typography".split(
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
        for (const [, dependency] of read(file.path).matchAll(/from ["']([^"']+)["']/g)) {
          if (dependency.startsWith("./")) {
            visit(dependency.slice(2));
          } else {
            const pkg = dependency
              .split("/")
              .slice(0, dependency.startsWith("@") ? 2 : 1)
              .join("/");
            assert.ok(pkg in starter || (name === "avatar" && pkg === "@flyck/image"), id + " requires " + pkg);
          }
        }
      }
      visit(name);
      assert.equal(item.files.length, visited.size, id);
    }
  }
  assert.deepEqual(
    items
      .filter((item) => !item.name.startsWith("ai-"))
      .map((item) => item.name)
      .sort(),
    names.sort(),
  );
});

void test("the native lab imports every registry family for both styling engines", () => {
  for (const engine of ["tailwind", "stylex"]) {
    const paths = new Map();
    for (const item of items.filter((item) => item.name.endsWith("-" + engine))) {
      for (const file of item.files) {
        const key = file.target
          .split("/")
          .at(-1)
          .replace(/\.tsx?$/, "");
        assert.equal(paths.get(key) ?? file.path, file.path);
        paths.set(key, file.path);
      }
    }
    const seen = new Set();
    function visit(path) {
      if (seen.has(path)) return;
      seen.add(path);
      for (const [, name] of read(path).matchAll(/from ["']\.\/([^"']+)["']/g)) {
        const target = name === "fixture" ? "registry/tests/fixture.tsx" : paths.get(name);
        assert.ok(target, "Missing preview source: " + name);
        visit(target);
      }
    }
    visit("registry/tests/lab.tsx");
    visit(paths.get("ai-chat"));
    for (const path of paths.values()) assert.ok(seen.has(path), "Missing lab import: " + path);
  }
});

void test("Atlas maps each family in both registries to exactly one gallery destination", () => {
  const catalog = JSON.parse(read("packages/examples/atlas/src/catalog.json"));
  const families = Object.values(catalog).flat();
  assert.equal(new Set(families).size, families.length);
  for (const engine of ["tailwind", "stylex"]) {
    assert.deepEqual(
      families.map((name) => name + "-" + engine).sort(),
      items
        .filter((item) => item.name.endsWith("-" + engine))
        .map((item) => item.name)
        .sort(),
    );
  }
});
