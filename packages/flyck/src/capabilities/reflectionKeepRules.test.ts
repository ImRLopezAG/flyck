import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "../..");
const source = readFileSync(join(root, "android/src/main/java/com/margelo/nitro/flyck/PatchedNitroUi.kt"), "utf8");
const rules = readFileSync(join(root, "android/consumer-rules.pro"), "utf8");

/** The `-keep…` block for one class, so a member is checked against the class it belongs to. */
function block(className: string) {
  const match = new RegExp(`-keep[a-z]*\\s+class\\s+${className.replaceAll(".", "\\.")}\\s*\\{([^}]*)\\}`).exec(rules);
  return match?.[1];
}

it("keeps every class PatchedNitroUi reflects on, with its INSTANCE and each member it looks up", () => {
  const probed = [...source.matchAll(/probe\("([\w.]+)"\)/g)].map((match) => match[1]!);
  expect(probed.length).toBeGreaterThan(0);
  for (const className of probed) {
    const members = block(className);
    expect(members, `${className} has a keep rule`).toBeDefined();
    expect(members).toMatch(/\bINSTANCE\b/);
  }
  // Each `?.method("name", …)` belongs to the probe it is called on.
  for (const [, probe, name] of source.matchAll(/(\w+)\?\.method\("(\w+)"/g)) {
    const className = new RegExp(`val ${probe} by lazy \\{ probe\\("([\\w.]+)"\\)`).exec(source)?.[1];
    expect(className, `${probe} is a probe`).toBeDefined();
    expect(block(className!), `${className}.${name} is kept`).toMatch(new RegExp(`\\b${name}\\(`));
  }
});

it("keeps JSRuntime.setActive, which it finds by its compiled name", () => {
  expect(source).toContain('"setActive');
  expect(block("com.margelo.nitroui.runtime.JSRuntime")).toMatch(/void setActive\*?\(boolean\)/);
});

it("catches each reflective call, not only the lookups", () => {
  const invokes = source.match(/\.invoke\(/g) ?? [];
  const guarded = source.match(/reflect\("[\w]+"\) \{[^}]*\.invoke\(/g) ?? [];
  expect(invokes.length).toBeGreaterThan(0);
  expect(guarded).toHaveLength(invokes.length);
});
