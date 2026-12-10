/*
This oracle owns `parseEnv`'s promise that a `.env` file reads as the names and values it writes,
checked on the record `parseEnv(source)` returns. It owns `src/plugin/loadEnvFiles.ts#parseEnv`,
which `loadEnv` runs on every `.env*` file before it overlays them and keeps the prefixed names.

```ts
parseEnv('export A=1 # note') // → { A: "1" }
parseEnv("A='x # not a comment'") // → { A: "x # not a comment" }
parseEnv('A="line one\\nline two"') // → { A: "line one\nline two" }: `\n` escapes in double quotes
parseEnv("A=1\nA=2") // → { A: "2" }: the last line for a name wins
```

Where is it easy to get wrong? Quoting: a quoted value may hold `#`, `=`, the other quotes, and in
single, double or backtick quotes whole lines that look like assignments; an unquoted value ends
at `#`. Line endings: a Windows file ends lines with `\r\n`.

Law "a file reads as it is written": for every list of assignments, each a name of word
characters, `.` or `-` and a value, written in one of dotenv's forms (unquoted when the value
allows it, or in single, double or backtick quotes, with a real newline or a `\n` escape in double
quotes), with or without `export`, with spaces or tabs around `=` and the value, with or without a
trailing `# comment`, between blank lines and comment lines, with `\n` or `\r\n` line endings,
`parseEnv` returns each name with the value of its last assignment, and no other name. It rests
on `parseEnv`'s JSDoc, "Parses dotenv syntax: comments, `export`, quoted values and `\n` escapes
in double quotes", and on `src/plugin/loadEnvFiles.test.ts`. When it breaks, an app is built with
an env value that differs from the one its `.env` file writes, or with one its comment hides.

The model is the list itself: the expected record maps each name to its last value. The
histories are generated assignments and layouts; each value is first cut to the characters its
form can hold (an unquoted value holds no `#`, newline, or opening quote, and no surrounding
space; a quoted one no quote of its own kind, and a double-quoted one no backslash, while a
single- or backtick-quoted one may end with a backslash, which is a literal character there). Constructed
histories put an assignment-looking line inside a quoted value, a `#` inside quotes, and CRLF line
endings, every run. The driver renders the file, calls `parseEnv`, and observes the record; the
check compares it with the model.

Limits: the name `__proto__` is not generated: `parseEnv` ignores it with a warning, checked in
`src/plugin/loadEnvFiles.test.ts`. Escapes other than `\n` and `\r` in double quotes, a backslash in double quotes, and
unterminated quotes are not generated, so what `parseEnv` does with them is not checked: the
`value.length > 1` guard decides only a lone quote (`A="`), which is one.
*/
import fc from "fast-check";
import { differs, oracleProperty, pass, type Observation } from "@tanstack/oracles";
import { parseEnv } from "./loadEnvFiles";

type Form = "bare" | "single" | "double" | "double-escaped" | "backtick";

interface Assignment {
  name: string;
  value: string;
  form: Form;
  exported: boolean;
  /** Spaces or tabs before the name, around `=`, and after the value. */
  space: [string, string, string];
  comment: boolean;
  /** A blank or comment line written before this assignment, if any. */
  before: "" | "blank" | "comment";
}

interface History {
  assignments: Assignment[];
  crlf: boolean;
}

const space = fc.constantFrom("", " ", "\t", "  ");
const assignment: fc.Arbitrary<Assignment> = fc.record({
  name: fc.string({ unit: fc.constantFrom(..."ABCDEFexport_.-19".split("")), minLength: 1, maxLength: 6 }),
  value: fc.string({ unit: fc.constantFrom(..."ABDFabefilnorstwxy 2469=#'\"`\\\n\té.".split("")), maxLength: 12 }),
  form: fc.constantFrom("bare", "single", "double", "double-escaped", "backtick"),
  exported: fc.boolean(),
  space: fc.tuple(space, space, space),
  comment: fc.boolean(),
  before: fc.constantFrom("", "blank", "comment"),
});
const arbitrary: fc.Arbitrary<History> = fc.record({
  assignments: fc.array(assignment, { maxLength: 10 }),
  crlf: fc.boolean(),
});

/** The value cut to what its form can hold, so the file says exactly that value. */
function held(item: Assignment): string {
  const { value } = item;
  switch (item.form) {
    case "bare":
      return value
        .replace(/[#\n]/g, "")
        .replace(/^['"`\s]+/, "")
        .replace(/\s+$/, "");
    case "single":
      return value.replace(/'/g, "");
    case "double":
    case "double-escaped":
      return value.replace(/["\\]/g, "");
    case "backtick":
      return value.replace(/`/g, "");
  }
}

function legal(item: Assignment): Assignment {
  return item.name === "__proto__" ? { ...item, name: "proto" } : item;
}

function render(history: History): string {
  const lines: string[] = [];
  for (const raw of history.assignments) {
    const item = legal(raw);
    const value = held(item);
    if (item.before === "blank") lines.push(item.space[0]);
    if (item.before === "comment") lines.push(`# ${item.name}=commented out`);
    const written =
      item.form === "bare"
        ? value
        : item.form === "single"
          ? `'${value}'`
          : item.form === "double"
            ? `"${value}"`
            : item.form === "double-escaped"
              ? `"${value.replace(/\n/g, "\\n")}"`
              : `\`${value}\``;
    const [lead, around, after] = item.space;
    const comment = item.comment ? `${item.form === "bare" && after === "" ? " " : after}# note "q" 'x'` : "";
    lines.push(`${lead}${item.exported ? "export " : ""}${item.name}${around}=${around}${written}${after}${comment}`);
  }
  return lines.join(history.crlf ? "\r\n" : "\n");
}

function model(history: History): Record<string, string> {
  const values: Record<string, string> = {};
  for (const raw of history.assignments) {
    const item = legal(raw);
    values[item.name] = held(item);
  }
  return values;
}

function driver(history: History, observe: (checkpoint: string, value: unknown) => void): void {
  const items = history.assignments.map(legal);
  if (items.some((item) => item.form !== "bare" && /\n[\w.-]+=/.test(held(item))))
    observe("reach", "assignment line inside quotes");
  if (items.some((item) => item.form !== "bare" && held(item).includes("#"))) observe("reach", "# inside quotes");
  if (history.crlf && items.length > 1) observe("reach", "CRLF line endings");
  if (items.some((item) => (item.form === "single" || item.form === "backtick") && held(item).endsWith("\\")))
    observe("reach", "backslash closing single or backtick quotes");
  try {
    observe("parsed", { value: parseEnv(render(history)) });
  } catch (error) {
    observe("parsed", { error: String(error) });
  }
}

function check(_history: History, observations: readonly Observation[], expected: Record<string, string>) {
  const parsed = observations.find((observation) => observation.checkpoint === "parsed")?.value;
  return differs("parsed", "a file reads as it is written", parsed, { value: expected }) ?? pass;
}

const base = (name: string, value: string, form: Form): Assignment => ({
  name,
  value,
  form,
  exported: false,
  space: ["", "", ""],
  comment: false,
  before: "",
});

const constructed = [
  {
    name: "an assignment line inside quotes",
    enters: ["assignment line inside quotes"],
    build: (generated: History): History => ({
      ...generated,
      assignments: [
        base("A", "first\nB=2", "double"),
        base("C", "x\nD=4 # y", "single"),
        base("E", "\nF=6", "backtick"),
        ...generated.assignments.slice(0, 6),
      ],
    }),
  },
  {
    name: "a # inside quotes",
    enters: ["# inside quotes"],
    build: (generated: History): History => ({
      ...generated,
      assignments: [...generated.assignments.slice(0, 6), { ...base("A", "x # y", "single"), comment: true }],
    }),
  },
  {
    name: "CRLF line endings",
    enters: ["CRLF line endings"],
    build: (generated: History): History => ({
      ...generated,
      crlf: true,
      assignments: [
        base("A", "one", "bare"),
        base("B", "two\nlines", "double-escaped"),
        ...generated.assignments.slice(0, 6),
      ],
    }),
  },
  {
    name: "a backslash before a closing single or backtick quote",
    enters: ["backslash closing single or backtick quotes"],
    build: (generated: History): History => ({
      ...generated,
      assignments: [
        base("A", "x\\", "single"),
        base("B", "y", "single"),
        base("C", "o\\", "backtick"),
        base("D", "w", "backtick"),
        ...generated.assignments.slice(0, 6),
      ],
    }),
  },
];

oracleProperty({
  id: "parseEnv: a file reads as it is written",
  owns: ["src/plugin/loadEnvFiles.ts#parseEnv"],
  law: {
    statement:
      "For every list of assignments written in dotenv's forms (unquoted, or single, double or backtick quotes with `\\n` escapes in double quotes and a backslash literal in single and backtick quotes), with or without `export`, spaces, trailing comments, blank and comment lines, and LF or CRLF line endings, parseEnv returns each name with the value of its last assignment, and no other name.",
    authority:
      'parseEnv JSDoc (src/plugin/loadEnvFiles.ts): "Parses dotenv syntax: comments, `export`, quoted values and `\\n` escapes in double quotes"; src/plugin/loadEnvFiles.test.ts.',
    limits:
      "The name __proto__ is not generated (it is ignored with a warning, see the unit tests); escapes other than \\n and \\r, backslashes in double quotes, and unterminated quotes are not generated.",
  },
  histories: {
    arbitrary,
    runs: 300,
    fixedSeeds: [20261208],
    states: [
      "assignment line inside quotes",
      "# inside quotes",
      "CRLF line endings",
      "backslash closing single or backtick quotes",
    ],
    constructed,
  },
  model: (history) => model(history),
  driver,
  check,
  calibrations: [
    {
      name: "a quoted value cut at its first line",
      law: "a file reads as it is written",
      history: { constructed: "an assignment line inside quotes" },
      corrupt: (trace) =>
        trace.map((observation) =>
          observation.checkpoint === "parsed"
            ? { ...observation, value: { value: { ...(observation.value as { value: object }).value, B: "2" } } }
            : observation,
        ),
    },
  ],
});
