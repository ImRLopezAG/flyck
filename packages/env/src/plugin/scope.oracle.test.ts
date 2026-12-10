/*
This oracle owns `moduleBindingReferences`' promise that an identifier counts as the module's
imported binding exactly when no inner declaration of the same name shadows it, checked on what the
returned predicate says for each `env.<field>` read in a program. It owns
`src/plugin/scope.ts#moduleBindingReferences`, which the env plugin uses to decide which
`env.X` reads to replace with the build's value.

```ts
import { env } from "./env";
env.A; // → bound: the import
function f(env) { env.B } // → not bound: a parameter shadows it
function g() { { var env } env.C } // → not bound: a var is the function's
namespace N { const env = 1; env.D } // → not bound: a namespace body is a scope
```

Where is it easy to get wrong? JavaScript has two kinds of scope: `let`, `const`, `class` and
block functions belong to the nearest block, and `var` to the nearest function, class static
block, or namespace body. Each construct that opens a scope must be known, or its declarations
leak to the module and its reads count as the import.

Law "a read is the import unless shadowed": for every program built from blocks, functions
(declarations, named expressions and arrows, with parameters, and constructors with parameter
properties), `for`-`of` loops, `catch` clauses with or without a binding,
class methods, named class expressions and static blocks, and TypeScript namespaces, nested to
any depth, with `let`, `const`, `var`, function, class and enum declarations named `env` or
another name, each binding a plain name or one inside a destructuring pattern (object, renamed,
array with a hole, rest, default), each `env.<field>`
read is bound exactly when walking out from it through the scopes that contain it, ECMAScript's
rules (ECMA-262 §9.1, §14.3.1 for `let`/`const`, §14.3.2 for `var`) and TypeScript's for
namespaces find no declaration of `env` before the module scope. It rests on the JSDoc: "Finds the
identifiers in `program` that refer to one of the module-level bindings in `names` (such as an
import), skipping any that a function parameter, `let`/`const`/`var`, catch parameter, class or
function name in an inner scope shadows", and on `src/plugin/scope.test.ts`. When it breaks, the
env plugin replaces a read of a local variable with the build's env value, or leaves an env read
unreplaced.

The model is a scope tree built from the generated program: each construct opens its scope and
declares its names where ECMAScript says; a read is bound when no scope between it and the module
declares `env`. The histories are generated programs. A constructed history puts a `const env`
and a read inside a namespace every run. The driver renders the program, parses it with rolldown's
parser as the plugin does, and observes the predicate's answer for each read, by field name; the
check compares them with the model, and also asks about an identifier with another name and a
node that is not an identifier, which are never the import.

A program the parser rejects is not legal input, and the oracle expects no reads for it. The
parser does not report redeclarations (`let env` beside a parameter `env`), so those are generated,
and read as declarations of `env` in the scope they sit in.

Limits: oxc's tree has no `parent` keys, so the walk's guard against them is not reached. A class
body holds no `var` of its own (its methods are functions), so whether a class scope receives
`var` is not observable. The module scope's own `parent` and `hoists` fields, and the `node.id`
guard on enums and `import x =`, decide nothing a caller sees: the walk stops at the module
either way, and those declarations always have a name. A read is the import whether it comes before or after its shadowing declaration in the
same scope (the temporal dead zone is not modelled, as in the code). Sloppy-mode function
declarations in `if` statements, `with`, and `eval` are not generated: the plugin runs on ES
modules, which are strict.
*/
import fc from "fast-check";
import { parseSync } from "rolldown/experimental";
import { differs, oracleProperty, pass, type Observation } from "@tanstack/oracles";
import { moduleBindingReferences } from "./scope";

type Decl = "let" | "const" | "var" | "function" | "class" | "enum";
type Container =
  | "block"
  | "function"
  | "arrow"
  | "forOf"
  | "catch"
  | "method"
  | "static"
  | "namespace"
  | "fnExpr"
  | "classExpr"
  | "ctor";
const CONTAINERS: Container[] = [
  "block",
  "function",
  "arrow",
  "forOf",
  "catch",
  "method",
  "static",
  "namespace",
  "fnExpr",
  "classExpr",
  "ctor",
];
/** Containers whose header binds a name the body sees: parameters, loop and catch variables, an expression's own name. */
const HEADED: Container[] = ["function", "arrow", "forOf", "catch", "method", "fnExpr", "classExpr", "ctor"];
/** Containers that open a scope receiving `var`. */
const VAR_SCOPES: Container[] = ["function", "arrow", "method", "static", "namespace", "fnExpr", "classExpr", "ctor"];

interface Statement {
  kind: "read" | "declare" | "nest";
  decl: Decl;
  /** Whether the declaration or the container's header names `env`. */
  env: boolean;
  /** How the name is bound: as is, or inside a destructuring pattern. */
  pattern: number;
  container: Container;
  body: Statement[];
}

const leaf = fc.record({
  kind: fc.constantFrom("read" as const, "declare" as const),
  decl: fc.constantFrom<Decl>("let", "const", "var", "function", "class", "enum"),
  env: fc.boolean(),
  pattern: fc.nat(6),
  container: fc.constantFrom<Container>("block"),
  body: fc.array(fc.constant(0), { maxLength: 0 }) as unknown as fc.Arbitrary<Statement[]>,
});

const { statements } = fc.letrec<{ statements: Statement[]; statement: Statement }>((tie) => ({
  statements: fc.array(tie("statement"), { maxLength: 4 }),
  statement: fc.oneof(
    { depthSize: "small", withCrossShrink: true },
    leaf,
    fc.record({
      kind: fc.constant("nest" as const),
      decl: fc.constantFrom<Decl>("let"),
      env: fc.boolean(),
      pattern: fc.nat(6),
      container: fc.constantFrom(...CONTAINERS),
      body: tie("statements") as fc.Arbitrary<Statement[]>,
    }),
  ),
}));

interface History {
  program: Statement[];
}
const arbitrary: fc.Arbitrary<History> = fc.record({ program: statements });

/** Renders the program; each read gets the next field name, `R0`, `R1`, …. */
function render(program: readonly Statement[]): string {
  let reads = 0;
  let names = 0;
  const name = (env: boolean) => (env ? "env" : `x${names++}`);
  /** A binding pattern in a declaration, loop or catch clause. */
  const binding = (id: string, pattern: number) =>
    [id, `{ ${id} }`, `{ k: ${id} }`, `[, ${id}]`, `[...${id}]`, `{ ${id} = 1 }`, `{ ...${id} }`][pattern]!;
  /** A parameter: a binding pattern, a rest parameter, or one with a default. */
  const parameter = (id: string, pattern: number) =>
    pattern === 4 ? `...${id}` : pattern === 5 ? `${id} = 1` : binding(id, pattern);
  const block = (body: readonly Statement[]): string => body.map(write).join("\n");
  const write = (statement: Statement): string => {
    if (statement.kind === "read") return `env.R${reads++};`;
    if (statement.kind === "declare") {
      const id = name(statement.env);
      if (statement.decl === "function") return `function ${id}() {}`;
      if (statement.decl === "class") return `class ${id} {}`;
      if (statement.decl === "enum") return `enum ${id} {}`;
      return `${statement.decl} ${binding(id, statement.pattern)} = {};`;
    }
    const id = name(statement.env);
    const header = parameter(id, statement.pattern);
    const bound = binding(id, statement.pattern);
    const inner = block(statement.body);
    switch (statement.container) {
      case "block":
        return `{\n${inner}\n}`;
      case "function":
        return `function f${names++}(${header}) {\n${inner}\n}`;
      case "arrow":
        return `const a${names++} = (${header}) => {\n${inner}\n};`;
      case "forOf":
        return `for (const ${bound} of []) {\n${inner}\n}`;
      case "catch":
        // A catch clause may bind nothing.
        return statement.pattern === 6 && !statement.env
          ? `try {} catch {\n${inner}\n}`
          : `try {} catch (${bound}) {\n${inner}\n}`;
      case "method":
        return `class K${names++} { m(${header}) {\n${inner}\n} }`;
      case "static":
        // The header names nothing here; a static block has no parameters.
        return `class S${names++} { static {\n${inner}\n} }`;
      case "namespace":
        return `namespace N${names++} {\n${inner}\n}`;
      case "ctor":
        // A parameter property binds a plain name.
        return `class P${names++} { constructor(private ${id}) {\n${inner}\n} }`;
      case "fnExpr":
        return `const q${names++} = function ${id}() {\n${inner}\n};`;
      case "classExpr":
        return `const c${names++} = class ${id} { m() {\n${inner}\n} };`;
    }
  };
  return block(program);
}

interface Scope {
  parent: Scope | undefined;
  env: boolean;
  /** Function, static-block, namespace and module scopes receive `var`. */
  vars: boolean;
}

/** For each read, in order: whether it is the import. */
function model(history: History): boolean[] {
  const module: Scope = { parent: undefined, env: false, vars: true };
  const reads: { scope: Scope }[] = [];
  const varScope = (scope: Scope) => {
    let current = scope;
    while (!current.vars) current = current.parent!;
    return current;
  };
  const walk = (body: readonly Statement[], scope: Scope) => {
    for (const statement of body) {
      if (statement.kind === "read") reads.push({ scope });
      else if (statement.kind === "declare") {
        if (statement.env) (statement.decl === "var" ? varScope(scope) : scope).env = true;
      } else {
        const opensVars = VAR_SCOPES.includes(statement.container);
        // A header binding lives in the scope the body sees: parameters, the loop or catch variable.
        const header: Scope = {
          parent: scope,
          env: HEADED.includes(statement.container) && statement.env,
          vars: opensVars,
        };
        // A function body may redeclare a parameter with `let` only as an error; model one scope for both.
        walk(statement.body, header);
      }
    }
  };
  walk(history.program, module);
  return reads.map(({ scope }) => {
    for (let current: Scope | undefined = scope; current !== module; current = current!.parent) {
      if (current!.env) return false;
    }
    // The import is the module's `env`; a module-level declaration would clash with it.
    return true;
  });
}

/**
 * A module-level `env` declaration clashes with the import, and so does a `var env` that hoists to
 * the module; turn those into other names.
 */
function legal(history: History): History {
  const fix = (body: readonly Statement[], top: boolean, inVarScope: boolean): Statement[] =>
    body.map((statement) => {
      if (statement.kind === "declare" && statement.env && (top || (statement.decl === "var" && !inVarScope)))
        return { ...statement, env: false };
      if (statement.kind !== "nest") return statement;
      return { ...statement, body: fix(statement.body, false, inVarScope || VAR_SCOPES.includes(statement.container)) };
    });
  return { program: fix(history.program, true, false) };
}

const source = (history: History) => `import { env } from "./env";\n${render(legal(history).program)}`;
/** Whether the program is legal input: the parser decides, as it does for the plugin. */
const parses = (history: History) => parseSync("file.ts", source(history)).errors.length === 0;

const safely = (run: () => boolean): boolean | string => {
  try {
    return run();
  } catch (error) {
    return `threw: ${String(error)}`;
  }
};

function driver(history: History, observe: (checkpoint: string, value: unknown) => void): void {
  const text = source(history);
  if (/namespace N\d+ \{\n[^{}]*(let|const|var) env/.test(text)) observe("reach", "env declared in a namespace");
  if (/catch \(x\d+\) \{\nvar env = \{\};\n\}\nenv\.R/.test(text))
    observe("reach", "var in a catch body read after it");
  const parsed = parseSync("file.ts", text);
  if (parsed.errors.length > 0) {
    observe("reads", "not legal input");
    return;
  }
  let isBound: (target: never) => boolean;
  try {
    isBound = moduleBindingReferences(parsed.program as never, new Set(["env"]));
  } catch (error) {
    observe("reads", `threw: ${String(error)}`);
    return;
  }
  // Only an identifier named like an import is one: not another name, nor another kind of node.
  observe("other targets", [
    safely(() => isBound({ type: "Identifier", name: "x0" } as never)),
    safely(() => isBound({ type: "ThisExpression", name: "env" } as never)),
  ]);
  const found: [number, boolean | string][] = [];
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (typeof node !== "object" || node === null) return;
    const record = node as { type?: string; object?: { type?: string; name?: string }; property?: { name?: string } };
    if (
      record.type === "MemberExpression" &&
      record.object?.name === "env" &&
      /^R\d+$/.test(record.property?.name ?? "")
    )
      found.push([Number(record.property!.name!.slice(1)), safely(() => isBound(record.object as never))]);
    for (const [key, child] of Object.entries(node)) if (key !== "parent") visit(child);
  };
  visit(parsed.program);
  observe(
    "reads",
    found.sort(([a], [b]) => a - b).map(([, bound]) => bound),
  );
}

function check(_history: History, observations: readonly Observation[], expected: boolean[] | string) {
  const read = (checkpoint: string) => observations.find((o) => o.checkpoint === checkpoint)?.value;
  const law = "a read is the import unless shadowed";
  if (typeof expected !== "string") {
    const others = differs("other targets", law, read("other targets"), [false, false]);
    if (others) return others;
  }
  return differs("reads", law, read("reads"), expected) ?? pass;
}

const read: Statement = { kind: "read", decl: "let", env: false, pattern: 0, container: "block", body: [] };
const declare = (decl: Decl): Statement => ({
  kind: "declare",
  decl,
  env: true,
  pattern: 0,
  container: "block",
  body: [],
});

oracleProperty({
  id: "moduleBindingReferences: a read is the import unless shadowed",
  owns: ["src/plugin/scope.ts#moduleBindingReferences"],
  // Names are declared only where a construct binds one, and a target is looked up only when it
  // is an identifier with an imported name.
  work: { ratio: 1 },
  law: {
    statement:
      "For every program of nested blocks, functions, arrows, for-of loops, catch clauses, class methods and static blocks, and namespaces, with let/const/var/function/class declarations, each env.<field> read is the import exactly when no scope between it and the module declares env, by ECMAScript's scoping rules (TypeScript's for namespaces).",
    authority:
      'moduleBindingReferences JSDoc (src/plugin/scope.ts): "skipping any that a function parameter, `let`/`const`/`var`, catch parameter, class or function name in an inner scope shadows"; ECMA-262 §14.3.1, §14.3.2; src/plugin/scope.test.ts.',
    limits: "The temporal dead zone, sloppy-mode block functions, with and eval are not modelled or generated.",
  },
  histories: {
    arbitrary,
    runs: 300,
    fixedSeeds: [20261208],
    states: ["env declared in a namespace", "var in a catch body read after it"],
    constructed: [
      {
        name: "a const env and a read in a namespace",
        enters: ["env declared in a namespace"],
        build: (generated: History): History => ({
          program: [
            {
              kind: "nest",
              decl: "let",
              env: false,
              pattern: 0,
              container: "namespace",
              body: [declare("const"), read],
            },
            read,
            ...generated.program.slice(0, 2),
          ],
        }),
      },
      {
        name: "a var in a catch body, read after the try in its function",
        enters: ["var in a catch body read after it"],
        build: (generated: History): History => ({
          program: [
            {
              kind: "nest",
              decl: "let",
              env: false,
              pattern: 0,
              container: "function",
              body: [
                { kind: "nest", decl: "let", env: false, pattern: 0, container: "catch", body: [declare("var")] },
                read,
              ],
            },
            read,
            ...generated.program.slice(0, 2),
          ],
        }),
      },
    ],
  },
  model: (history) => (parses(history) ? model(legal(history)) : "not legal input"),
  driver,
  check,
  calibrations: [
    {
      name: "a shadowed read counts as the import",
      law: "a read is the import unless shadowed",
      history: { constructed: "a const env and a read in a namespace" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "reads" && Array.isArray(o.value) ? { ...o, value: o.value.map(() => true) } : o,
        ),
    },
  ],
});
