/*
This oracle owns `parseJsonc`'s promise that a tsconfig written as JSON with comments and trailing
commas reads as the JSON value it spells, checked on the value `parseJsonc(text)` returns. It owns
`src/plugin/tsconfigPaths.ts#parseJsonc`, which `readTsconfigPaths` and `readCompilerOptionKeys`
use to read the app's tsconfig.json and every config it extends.

```ts
parseJsonc('{"paths": {"@/*": ["./src/*"]}}') // → the same value as JSON.parse
parseJsonc('{\n  // note\n  "a": [1, 2,],\n}') // → { a: [1, 2] }: comments and trailing commas carry no value
parseJsonc('{"a": "x, }"}') // → { a: "x, }" }: string contents are data
```

Where is it easy to get wrong? Stripping comments and trailing commas with a pattern over the
whole text also edits string contents: a path such as `"./src/a, ]"` or a comment-looking
`"//cdn"` inside a string is data, not syntax, and must come back unchanged.

Two parts make the behavior necessary: the string, whose contents JSON treats as data whatever
characters they hold (RFC 8259 §7), and the decoration, the comments and trailing commas that
JSONC adds between tokens and that carry no value.

Law "JSON is JSONC": for every JSON text, with any JSON whitespace between tokens,
`parseJsonc(text)` deep-equals `JSON.parse(text)`. Law "decoration is ignored": for every JSON
value, rendered with line comments, block comments and whitespace between its tokens and a
trailing comma after the last member of each non-empty object or array, `parseJsonc` returns that
value. Both rest on `parseJsonc`'s JSDoc, "Parses tsconfig's JSON with comments and trailing
commas", which names JSON (RFC 8259) extended by comments and trailing commas, the format
TypeScript reads tsconfig.json in; and on `src/cli/conventions.test.ts`, which reads a tsconfig
with a comment and a trailing comma. When a law breaks, a caller sees an alias target, `baseUrl`,
or `extends` path that differs from the one the file spells.

The model is JSON itself: the expected value is `JSON.parse` of the plain JSON rendering of the
same value, so it shares no code with production. The histories are fast-check's JSON values
(strings over every code point but lone surrogates, keys included) and a layout that picks the
whitespace or comment in each gap between tokens. Comments carry quotes, commas before closing
brackets, and the other comment's opener, so they also test that a comment is not read as a
string. Constructed histories put a comma before a closing bracket inside a string, a comment
opener inside a string, and an escaped quote followed by such text, every run. The driver renders the text, calls `parseJsonc`, and
observes the returned value, or the error it throws; the check compares it with the model.

Limits: text that is not JSONC is not generated, so what `parseJsonc` does with it is not
checked: an unterminated string throws, but an unterminated block comment ends the text quietly
(`{"a":1} /* open` reads as `{a: 1}`), where TypeScript reports the comment as unterminated; nothing written
decides which `parseJsonc` owes. The scanner's end-of-text guards (`index < text.length` in the
string and line-comment loops) differ from `<=` only by one more step past the end, which returns
nothing a caller sees. Lone surrogates in strings are not generated.
*/
import fc from "fast-check";
import { differs, oracleProperty, pass, type Observation } from "@tanstack/oracles";
import { parseJsonc } from "./tsconfigPaths";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

interface History {
  value: Json;
  /** The decoration picked for each gap between tokens, cycled. */
  layout: number[];
}

const json: fc.Arbitrary<Json> = fc.jsonValue({ maxDepth: 3, stringUnit: "binary" }) as fc.Arbitrary<Json>;
const arbitrary: fc.Arbitrary<History> = fc.record({
  value: json,
  layout: fc.array(fc.nat({ max: 9 }), { minLength: 1, maxLength: 12 }),
});

/** JSON whitespace (RFC 8259 §2). */
const WHITESPACE = ["", " ", "\n  ", "\t", "\r\n"];
/** Comments as TypeScript reads them in tsconfig.json, with text that looks like syntax. */
const COMMENTS = ['// a "q", } and /* x\n', '/* a, ] "q" // */', "/**/", "/*/ , ] */", '/* "\n, }\n*/'];

/** Renders `value` as JSON text; `decorate` also puts comments between tokens and trailing commas. */
function render(value: Json, layout: readonly number[], decorate: boolean): string {
  let gapIndex = 0;
  const gap = () => {
    const pick = layout[gapIndex++ % layout.length]!;
    return decorate ? [...WHITESPACE, ...COMMENTS][pick]! : WHITESPACE[pick % WHITESPACE.length]!;
  };
  const write = (node: Json): string => {
    if (Array.isArray(node)) {
      if (node.length === 0) return `[${gap()}]`;
      const items = node.map((item) => `${gap()}${write(item)}${gap()}`);
      return `[${items.join(",")}${decorate ? `,${gap()}` : ""}]`;
    }
    if (node !== null && typeof node === "object") {
      const entries = Object.entries(node);
      if (entries.length === 0) return `{${gap()}}`;
      const members = entries.map(
        ([key, item]) => `${gap()}${JSON.stringify(key)}${gap()}:${gap()}${write(item)}${gap()}`,
      );
      return `{${members.join(",")}${decorate ? `,${gap()}` : ""}}`;
    }
    return JSON.stringify(node);
  };
  const text = `${gap()}${write(value)}${gap()}`;
  // A line comment may also end the file, with no newline after it.
  return decorate && layout[0]! % 2 === 1 ? `${text}// end` : text;
}

/** Every string in a value, keys included. */
function strings(value: Json): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value !== null && typeof value === "object")
    return Object.entries(value).flatMap(([key, item]) => [key, ...strings(item)]);
  return [];
}

/** The states the laws need: string contents that a pattern over the whole text would misread. */
function reach(history: History, observe: (checkpoint: string, value: unknown) => void): void {
  const all = strings(history.value);
  if (all.some((text) => /,\s*[}\]]/.test(text))) observe("reach", "comma before a bracket in a string");
  if (all.some((text) => text.includes("//") || text.includes("/*"))) observe("reach", "comment opener in a string");
  if (all.some((text) => /"[^"]*(\/\/|\/\*|,\s*[}\]])/.test(text)))
    observe("reach", "escaped quote before syntax-like text");
}

/** The model: the value plain JSON gives for the same value. */
function model(history: History): unknown {
  return JSON.parse(render(history.value, [0], false));
}

function driver(decorate: boolean) {
  return (history: History, observe: (checkpoint: string, value: unknown) => void) => {
    reach(history, observe);
    try {
      observe("parsed", { value: parseJsonc(render(history.value, history.layout, decorate)) });
    } catch (error) {
      observe("parsed", { error: String(error) });
    }
  };
}

function check(law: string) {
  return (_history: History, observations: readonly Observation[], expected: unknown) => {
    const parsed = observations.find((observation) => observation.checkpoint === "parsed")?.value;
    return differs("parsed", law, parsed, { value: expected }) ?? pass;
  };
}

/** Constructed histories: strings that hold the tricky text, in a generated layout. */
const constructed = [
  {
    name: "comma before a closing bracket in a string",
    enters: ["comma before a bracket in a string"],
    build: (generated: History): History => ({ ...generated, value: ["./src/a, ]", { "x,}": "y,\n}" }] }),
  },
  {
    name: "comment opener in a string",
    enters: ["comment opener in a string"],
    build: (generated: History): History => ({ ...generated, value: ["https://cdn/*.js", "//"] }),
  },
  {
    name: "escaped quote before syntax-like text",
    enters: [
      "escaped quote before syntax-like text",
      "comment opener in a string",
      "comma before a bracket in a string",
    ],
    build: (generated: History): History => ({
      ...generated,
      value: ['say "hi" // not a comment', '"/* nor this', 'end", ]'],
    }),
  },
];

/** A wrong answer: a string that lost its comma before a bracket. */
const dropComma = (trace: readonly Observation[]) =>
  trace.map((observation) =>
    observation.checkpoint === "parsed"
      ? {
          ...observation,
          value: JSON.parse(JSON.stringify(observation.value).replace(/,(\s*[}\]])/g, "$1")) as unknown,
        }
      : observation,
  );

const histories = {
  arbitrary,
  runs: 100,
  fixedSeeds: [20261208],
  states: ["comma before a bracket in a string", "comment opener in a string", "escaped quote before syntax-like text"],
  constructed,
};

oracleProperty({
  id: "parseJsonc: JSON is JSONC",
  owns: ["src/plugin/tsconfigPaths.ts#parseJsonc"],
  // The scanner tests the next character only after the current one opens a comment.
  work: { ratio: 1.05 },
  law: {
    statement:
      "For every JSON text, with any JSON whitespace between tokens, parseJsonc(text) deep-equals JSON.parse(text).",
    authority:
      'parseJsonc JSDoc (src/plugin/tsconfigPaths.ts): "Parses tsconfig\'s JSON with comments and trailing commas"; JSON per RFC 8259, where string contents are data (§7).',
    limits: "Only valid JSON text is generated; lone surrogates are not generated.",
  },
  histories,
  model: (history) => model(history),
  driver: driver(false),
  check: check("JSON is JSONC"),
  calibrations: [
    {
      name: "a string loses its comma before a bracket",
      law: "JSON is JSONC",
      history: { constructed: "comma before a closing bracket in a string" },
      corrupt: dropComma,
    },
  ],
});

oracleProperty({
  id: "parseJsonc: decoration is ignored",
  owns: ["src/plugin/tsconfigPaths.ts#parseJsonc"],
  // The scanner tests the next character only after the current one opens a comment.
  work: { ratio: 1.05 },
  law: {
    statement:
      "For every JSON value rendered with line comments, block comments and whitespace between tokens, and a trailing comma after the last member of each non-empty object or array, parseJsonc returns that value.",
    authority:
      'parseJsonc JSDoc (src/plugin/tsconfigPaths.ts): "Parses tsconfig\'s JSON with comments and trailing commas"; src/cli/conventions.test.ts reads a tsconfig with a line comment and a trailing comma.',
    limits: "Unterminated comments and strings are not generated; lone surrogates are not generated.",
  },
  histories,
  model: (history) => model(history),
  driver: driver(true),
  check: check("decoration is ignored"),
  calibrations: [
    {
      name: "a comment opener inside a string is read as a comment",
      law: "decoration is ignored",
      history: { constructed: "comment opener in a string" },
      corrupt: (trace) =>
        trace.map((observation) =>
          observation.checkpoint === "parsed"
            ? {
                ...observation,
                value: JSON.parse(JSON.stringify(observation.value).replace("https://cdn/*.js", "https:")) as unknown,
              }
            : observation,
        ),
    },
  ],
});
