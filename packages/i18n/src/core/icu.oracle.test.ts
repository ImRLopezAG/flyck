/*
This oracle owns `compareMessages`'s promise that a translation is checked against its English
source by argument: it reports each argument the translation leaves out or adds, and each one it
uses to format another kind of value, checked on the issues `compareMessages(id, source, target)`
returns. It owns `src/core/icu.ts#compareMessages`, which `validateCatalogs` runs on every
translated message when catalogs are checked.

```ts
compareMessages("id", "{n, plural, other {# items}}", "{n}") // → []: Japanese has no plural forms
compareMessages("id", "{d, date}", "{d, plural, other {x}}") // → argument-role: a date never becomes a plural
compareMessages("id", "Hi {name}", "Hallo") // → missing-argument
compareMessages("id", "Hi", "Hallo {x}") // → extra-argument
```

Where is it easy to get wrong? Arguments nest: one inside a plural branch, a select case or a tag
still counts, and an argument may appear several times with several roles. Names are user text
and may shadow object keys (`constructor`).

Law "issues by argument": for every source and translation built from arguments with roles
(plain, number, date, time, select, plural, selectordinal, tag), at the top level or nested in a
plural branch, a select case or a tag, and each parsing: the issues are, for each source argument
in name order, `missing-argument` when the translation leaves it out, else `argument-role` when
one of the translation's roles formats a kind of value none of the source's roles formats; then
`extra-argument` for each translation argument the source lacks, in name order; each message
names the id and the argument as the code's text does. A role formats a kind: plain any value;
number, plural and selectordinal a number; date and time a date; select a string; a tag a tag
function, which no other role may stand for. Law "unparsable text": when the source does not
parse, the only issue is `invalid-source`; else when the translation does not, it is
`invalid-target`. Both rest on `compareMessages`'s JSDoc ("both must parse, use only the source's
argument names, keep every one, and use each with a role that formats the same kind of value") and
`compatible`'s JSDoc ("a plural may become `{count}` or `{count, number}` ..., and `{n}` may
become `{n, number}`, but a date never becomes a plural, nor a tag a value"). When a law breaks, a
translation that drops a value or formats it as the wrong kind ships, or a correct one is
rejected.

The model computes the issues from the generated arguments: each name's roles, and the kind each
role formats. The histories are lists of arguments for each side, the containers they sit in, and
whether either side is broken with an unclosed brace or a plural or select with no `other` case
(`parseMessage` requires one). A constructed history reaches a name that
an object inherits and a plural that becomes plain, every run. The driver renders both messages,
calls `compareMessages`, and observes the issue codes and messages; the check compares them with
the model.

Limits: FormatJS's own parse-error text is not checked, only that the issue gives one. The
labels of the kinds are arbitrary: any distinct label for select's kind behaves the same.
Argument names are unique map keys, so the name sort never compares two equal names. A
plain `{n}` in the source accepts any role in the translation, including `date`; nothing
written says whether `{n}` may become `{n, date}`, so the oracle follows the code's table. Option
keys are not compared, as the JSDoc states.
*/
import fc from "fast-check";
import { differs, oracleProperty, pass, type Observation } from "@tanstack/oracles";
import { compareMessages } from "./icu";

const ROLES = ["plain", "number", "date", "time", "select", "plural", "selectordinal", "tag"] as const;
type Role = (typeof ROLES)[number];
const KIND: Record<Role, string> = {
  plain: "any",
  number: "number",
  plural: "number",
  selectordinal: "number",
  date: "date",
  time: "date",
  select: "string",
  tag: "tag",
};
const NAMES = ["a", "b", "count", "constructor", "B"];

interface Argument {
  name: string;
  role: Role;
  /** The container it sits in. */
  inside: "top" | "plural" | "select" | "tag";
}
interface History {
  source: Argument[];
  target: Argument[];
  broken: "none" | "source" | "target" | "both";
  /** How a broken side is broken: an unclosed brace, or a plural or select with no `other`. */
  breakage: "brace" | "no-other-plural" | "no-other-select";
}

const argument: fc.Arbitrary<Argument> = fc.record({
  name: fc.constantFrom(...NAMES),
  role: fc.constantFrom(...ROLES),
  inside: fc.constantFrom("top", "plural", "select", "tag"),
});
const arbitrary: fc.Arbitrary<History> = fc.record({
  source: fc.array(argument, { maxLength: 4 }),
  target: fc.array(argument, { maxLength: 4 }),
  broken: fc.constantFrom("none", "none", "none", "source", "target", "both"),
  breakage: fc.constantFrom("brace", "no-other-plural", "no-other-select"),
});

function one(arg: Argument): string {
  const { name } = arg;
  switch (arg.role) {
    case "plain":
      return `{${name}}`;
    case "number":
    case "date":
    case "time":
      return `{${name}, ${arg.role}}`;
    case "select":
      return `{${name}, select, x {x} other {y}}`;
    case "plural":
      return `{${name}, plural, one {# one} other {# more}}`;
    case "selectordinal":
      return `{${name}, selectordinal, other {#.}}`;
    case "tag":
      return `<${name}>text</${name}>`;
  }
}

/** Container arguments: each nested argument sits inside one of these. */
const WRAP = { plural: "wp", select: "ws", tag: "wt" } as const;

function render(args: readonly Argument[], broken: false | History["breakage"]): string {
  const parts = args.map((arg) => {
    const body = `x ${one(arg)} y`;
    if (arg.inside === "plural") return `{wp, plural, other {${body}}}`;
    if (arg.inside === "select") return `{ws, select, other {${body}}}`;
    if (arg.inside === "tag") return `<wt>${body}</wt>`;
    return body;
  });
  const tail =
    broken === "brace"
      ? " {"
      : broken === "no-other-plural"
        ? " {a, plural, one {#}}"
        : broken === "no-other-select"
          ? " {a, select, x {y}}"
          : "";
  return `Hi ''quoted'' ${parts.join(" and ")}${tail}`;
}

function roles(args: readonly Argument[]): Map<string, Set<Role>> {
  const out = new Map<string, Set<Role>>();
  const add = (name: string, role: Role) => out.set(name, (out.get(name) ?? new Set()).add(role));
  for (const arg of args) {
    add(arg.name, arg.role);
    if (arg.inside !== "top")
      add(WRAP[arg.inside], arg.inside === "plural" ? "plural" : arg.inside === "select" ? "select" : "tag");
  }
  return out;
}

/** Whether a translation role formats a kind of value the source's roles format. */
function sameKind(source: Set<Role>, role: Role): boolean {
  const kinds = new Set([...source].map((r) => KIND[r]));
  const kind = KIND[role];
  if (kind === "tag" || kinds.has("tag")) return kind === "tag" && kinds.has("tag");
  if (kind === "any") return true;
  const typed = [...kinds].filter((k) => k !== "any");
  return typed.length === 0 || typed.includes(kind);
}

type Issue = { id: string; code: string; message: string };
const ID = "greeting";

function model(history: History): Issue[] {
  if (history.broken === "source" || history.broken === "both")
    return [{ id: ID, code: "invalid-source", message: `${ID}: cannot parse English message: <reason>` }];
  if (history.broken === "target")
    return [{ id: ID, code: "invalid-target", message: `${ID}: cannot parse translation: <reason>` }];
  const source = roles(history.source);
  const target = roles(history.target);
  const byName = (map: Map<string, Set<Role>>) => [...map.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const sorted = (set: Set<Role>) => [...set].sort().join("/");
  const issues: Issue[] = [];
  for (const name of byName(source)) {
    const theirs = target.get(name);
    if (theirs === undefined)
      issues.push({ id: ID, code: "missing-argument", message: `${ID}: translation omits {${name}}` });
    else if (![...theirs].every((role) => sameKind(source.get(name)!, role)))
      issues.push({
        id: ID,
        code: "argument-role",
        message: `${ID}: {${name}} is ${sorted(source.get(name)!)} in English but ${sorted(theirs)} in translation`,
      });
  }
  for (const name of byName(target))
    if (!source.has(name))
      issues.push({ id: ID, code: "extra-argument", message: `${ID}: translation adds unknown {${name}}` });
  return issues;
}

function driver(history: History, observe: (checkpoint: string, value: unknown) => void): void {
  const names = new Set([...history.source, ...history.target].map((arg) => arg.name));
  if (names.has("constructor")) observe("reach", "inherited object key as a name");
  const source = roles(history.source);
  const target = roles(history.target);
  if ([...source].some(([name, set]) => set.has("plural") && target.get(name)?.has("plain")))
    observe("reach", "plural becomes plain");
  const brokenSide = (side: "source" | "target") =>
    history.broken === side || history.broken === "both" ? history.breakage : false;
  const sourceText = render(history.source, brokenSide("source"));
  const targetText = render(history.target, brokenSide("target"));
  try {
    const issues = compareMessages(ID, sourceText, targetText).map((issue) => ({
      id: issue.id,
      code: issue.code,
      // A parse error's reason is FormatJS's text; the law owns that there is one.
      message: issue.message.replace(
        /(cannot parse (?:English message|translation): )(?!undefined$)(.+)$/s,
        "$1<reason>",
      ),
    }));
    observe("issues", issues);
  } catch (error) {
    observe("issues", `threw: ${String(error)}`);
  }
}

function check(_history: History, observations: readonly Observation[], expected: Issue[]) {
  const issues = observations.find((o) => o.checkpoint === "issues")?.value;
  return differs("issues", "issues by argument", issues, expected) ?? pass;
}

oracleProperty({
  id: "compareMessages: issues by argument",
  owns: ["src/core/icu.ts#compareMessages"],
  law: {
    statement:
      "For every source and translation built from arguments with roles, at the top level or nested, compareMessages reports invalid-source or invalid-target when one does not parse; otherwise, in name order, missing-argument for each source argument the translation leaves out, argument-role for each it uses to format a kind of value the source does not, then extra-argument for each it adds.",
    authority:
      'compareMessages JSDoc (src/core/icu.ts): "both must parse, use only the source\'s argument names, keep every one, and use each with a role that formats the same kind of value"; compatible JSDoc: "a plural may become `{count}` or `{count, number}` ..., and `{n}` may become `{n, number}`, but a date never becomes a plural, nor a tag a value".',
    limits:
      "A plain source argument accepts any translation role, as the code's table does; option keys are not compared.",
  },
  histories: {
    arbitrary,
    runs: 400,
    fixedSeeds: [20261208],
    states: ["inherited object key as a name", "plural becomes plain"],
    constructed: [
      {
        name: "a plural that becomes plain, named like an object key",
        enters: ["inherited object key as a name", "plural becomes plain"],
        build: (generated: History): History => ({
          ...generated,
          broken: "none",
          // No tag in the source, so the translation's wrapping tag is always an extra argument.
          source: [
            { name: "constructor", role: "plural", inside: "top" },
            ...generated.source.filter((arg) => arg.inside !== "tag" && arg.role !== "tag").slice(0, 3),
          ],
          target: [{ name: "constructor", role: "plain", inside: "tag" }, ...generated.target.slice(0, 3)],
        }),
      },
    ],
  },
  model: (history) => model(history),
  driver,
  check,
  calibrations: [
    {
      name: "an extra argument goes unreported",
      law: "issues by argument",
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "issues"
            ? { ...o, value: (o.value as Issue[]).filter((issue) => issue.code !== "extra-argument") }
            : o,
        ),
      history: { constructed: "a plural that becomes plain, named like an object key" },
    },
  ],
});
