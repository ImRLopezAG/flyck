import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const elements =
  "chat confirmation inline-citation message prompt-input sources suggestion tool chain-of-thought checkpoint context file-tree model-selector plan queue reasoning stack-trace subagent task terminal test-results";
const ordinary = "attachment bubble code-block marker message-shell message-scroller questionnaire trace";
const names = [...elements.split(" "), ...ordinary.split(" ")];
const { items } = JSON.parse(readFileSync("registry.json", "utf8"));
const dependencies = JSON.parse(readFileSync("packages/create-flyck/template/package.json", "utf8")).dependencies;

function closure(entry, engine) {
  const seen = new Map();
  function visit(name) {
    if (seen.has(name)) return;
    const root = name.startsWith("ai-") ? "ai" : name === "layout" ? engine : "native";
    const base = "registry/" + root + "/" + name;
    const filename = name + (existsSync(base + ".tsx") ? ".tsx" : ".ts");
    const path = "registry/" + root + "/" + filename;
    seen.set(name, { path, type: "registry:file", target: "src/components/ui/" + filename });
    for (const [, specifier] of readFileSync(path, "utf8").matchAll(/from ["']([^"']+)["']/g)) {
      if (specifier.startsWith("./")) visit(specifier.slice(2));
      else
        assert.ok(
          Object.keys(dependencies).some((pkg) => specifier === pkg || specifier.startsWith(pkg + "/")),
          specifier,
        );
    }
  }
  visit(entry);
  return Array.from(seen.values());
}

test("all 21 AI Elements and eight chat controls install their exact source closure in both engines", () => {
  const expected = names.flatMap((name) =>
    ["tailwind", "stylex"].map((engine) => ({
      name: "ai-" + name + "-" + engine,
      type: "registry:item",
      files: closure("ai-" + name, engine),
    })),
  );
  assert.deepEqual(
    items.filter((item) => item.name.startsWith("ai-")),
    expected,
  );
  assert.deepEqual(items.slice(0, 58), expected);
  for (const item of expected.filter((item) => item.name.startsWith("ai-message-shell-"))) {
    assert.ok(!item.files.some((file) => file.path.endsWith("/ai-message.tsx")));
  }
});
