import { parseSync } from "rolldown/experimental";
import { expect, test } from "vite-plus/test";
import { moduleBindingReferences } from "./scope";

/** The `env` identifiers in `source` (in order) that resolve to the module-level import. */
function bound(source: string): boolean[] {
  const program = parseSync("file.ts", `import { env } from "./env";\n${source}`).program as never;
  const isBound = moduleBindingReferences(program, new Set(["env"]));
  const out: boolean[] = [];
  const visit = (node: unknown, key?: string): void => {
    if (Array.isArray(node)) return node.forEach((child) => visit(child));
    if (typeof node !== "object" || node === null) return;
    const record = node as Record<string, unknown> & { type?: string; name?: string };
    if (record.type === "Identifier" && record.name === "env" && key === "object") out.push(isBound(record as never));
    for (const [childKey, child] of Object.entries(record)) if (childKey !== "parent") visit(child, childKey);
  };
  visit(program);
  return out;
}

test("for-of bindings shadow the import only inside the loop", () => {
  expect(bound(`for (const env of []) env.A;\nenv.B;`)).toEqual([false, true]);
});

test("a var in a nested block shadows the import in its whole function", () => {
  expect(bound(`function f() { env.A; { var env = 1; } }\nenv.B;`)).toEqual([false, true]);
});

test("a function declaration named like the import shadows it in its scope", () => {
  expect(bound(`function g() { function env() {} return env.A; }\nenv.B;`)).toEqual([false, true]);
});

test("class methods' parameters shadow the import", () => {
  expect(bound(`class C { m(env) { return env.A; } n() { return env.B; } }`)).toEqual([false, true]);
});

test("array holes in patterns and literals don't stop the scan", () => {
  expect(bound(`const [, first] = [1, , 2];\nfunction f([, env]) { return env.A; }\nenv.B;`)).toEqual([false, true]);
});

test("declarations in a namespace body shadow the import only inside it", () => {
  expect(bound(`namespace N { const env = 1; env.A; }\nnamespace M { { var env = 1; } env.B; }\nenv.C;`)).toEqual([
    false,
    false,
    true,
  ]);
});
