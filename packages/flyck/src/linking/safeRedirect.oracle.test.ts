/*
This oracle owns `safeRedirect`'s promise that a `redirect` value from a URL anyone can open comes
back as an href inside the app that matches a route, or as `/`, checked on the string
`safeRedirect(router, value)` returns. It owns `src/linking/safeRedirect.ts#safeRedirect`, which
the auth gate runs on `?redirect=…` before it navigates after sign-in.

```ts
safeRedirect(router, "/settings?tab=a#top") // → "/settings?tab=a#top": an app href that matches a route
safeRedirect(router, "//evil.com") // → "/": another host
safeRedirect(router, "/.//evil.com") // → "/": dot segments must not turn it into "//evil.com"
safeRedirect(router, 42) // → "/"
```

Where is it easy to get wrong? The check on the raw text and the href returned differ: URL parsing
removes tabs and newlines and resolves `.` and `..` segments, so text that starts with one slash
can come out starting with two, an href another origin reads as a host (`//evil.com`).

Law "stays in the app": for every value, of any type, and every route tree, including one with a
catch-all route, `safeRedirect` returns `/` for a value that is not a string starting with one
slash (a relative href such as `settings` is not an app href), and otherwise `/` or a string that starts with exactly one slash and no
backslash after it, whose path the route tree matched, and that `safeRedirect` returns unchanged
when given again. Law "keeps an app href": for every href built from path segments of URL-safe
characters that the route tree matches, with an optional query and fragment, `safeRedirect`
returns it unchanged. Both rest on its JSDoc, "`value` when it is an app href that matches a
route, otherwise `/`. A `redirect` search param comes from a URL anyone can open, so it must never
point at another app or a page outside the route tree", and on the auth guide
(apps/docs/content/docs/(framework)/features/auth.mdx): "a `redirect` that is not a path matching a route in
the app falls back to `/`". When the first breaks, a crafted sign-in link sends a signed-in user to
another host; when the second breaks, a user lands on `/` instead of the screen they opened.

The model is the route tree: a set of first segments, or every path when it has a catch-all
route, and for the second law the href itself. The histories build the value from pieces that
URL parsing treats specially (slashes, backslashes, dot segments and their encodings, tabs,
newlines, `@`, schemes), or pick a non-string. A constructed history puts a dot segment before a
double slash, under a catch-all route, every run. The driver calls `safeRedirect`, then calls it
again on the result, and records the paths the router was asked about; the check tests both laws.

Limits: the router is a stand-in that matches by first segment, so router-core's own matching is
not checked here. No generated string makes URL parsing against the app origin throw, so the
`catch` that returns `/` is not reached. A value whose parsed host is not the app's
(`/\t/evil.com/settings`) is rejected before its path is read; returning its path would also stay in
the app, so only the work bound holds that check.
*/
import fc from "fast-check";
import { oracleProperty, pass, violation, type Observation } from "@tanstack/oracles";
import { safeRedirect } from "./safeRedirect";

const ROUTES = ["", "settings", "posts", "a"];

interface History {
  /** The pieces of a hostile value, joined. */
  pieces: string[];
  /** Whether the value starts with one slash before the pieces. */
  slash: boolean;
  /** A non-string to pass instead, by index, or -1 for the string. */
  other: number;
  /** Whether the route tree has a catch-all route. */
  splat: boolean;
}

const PIECES = [
  "/",
  "//",
  "\\",
  ".",
  "..",
  "%2e",
  "%2F",
  "%5C",
  "evil.com",
  "settings",
  "posts",
  "a",
  "?x=1",
  "#h",
  "\t",
  "\n",
  " ",
  "@",
  ":",
  "nitro:",
  "https:",
];
const OTHERS: unknown[] = [undefined, null, 42, ["/settings"], { toString: () => "/settings" }];

const arbitrary: fc.Arbitrary<History> = fc.record({
  pieces: fc.array(fc.constantFrom(...PIECES), { maxLength: 7 }),
  slash: fc.boolean(),
  other: fc.integer({ min: -1, max: OTHERS.length - 1 }),
  splat: fc.boolean(),
});

const value = (history: History): unknown =>
  history.other >= 0 ? OTHERS[history.other] : `${history.slash ? "/" : ""}${history.pieces.join("")}`;

/** The route tree: a path matches when its first segment names a route, or always with a catch-all. */
const matches = (splat: boolean, pathname: string) => splat || ROUTES.includes(pathname.split("/")[1] ?? "");

function router(splat: boolean, asked: string[]) {
  return {
    getMatchedRoutes(pathname: string) {
      asked.push(pathname);
      return [undefined, {}, matches(splat, pathname) ? { id: pathname } : undefined] as const;
    },
  };
}

function driver(history: History, observe: (checkpoint: string, value: unknown) => void): void {
  const input = value(history);
  if (typeof input === "string" && /\/\.{1,2}\/\/|%2e\/\//i.test(input)) observe("reach", "dot segment before //");
  const asked: string[] = [];
  const result = safeRedirect(router(history.splat, asked), input);
  observe("result", result);
  observe("again", safeRedirect(router(history.splat, []), result));
  observe("asked", asked);
}

/** Where `href`'s path ends: at its query or fragment. */
const pathOf = (href: string) => href.split(/[?#]/)[0]!;

function check(history: History, observations: readonly Observation[]) {
  const read = (checkpoint: string) => observations.find((o) => o.checkpoint === checkpoint)?.value;
  const result = read("result");
  const again = read("again");
  const asked = read("asked") as string[];
  const law = "stays in the app";
  if (typeof result !== "string") return violation("result", "not a string", law, { actual: result, expected: "/" });
  if (result === "/") return pass;
  const input = value(history);
  if (typeof input !== "string" || !/^\/(?![/\\])/.test(input))
    return violation("result", "a value that is not a path from the app root was kept", law, {
      actual: result,
      expected: "/",
    });
  if (!/^\/(?![/\\])/.test(result))
    return violation("result", "does not start with exactly one slash", law, { actual: result, expected: "/" });
  if (!asked.includes(pathOf(result)) || !matches(history.splat, pathOf(result)))
    return violation("result", "its path was not matched against the route tree", law, {
      actual: result,
      expected: "/",
    });
  if (again !== result) return violation("again", "changes when given again", law, { actual: again, expected: result });
  return pass;
}

oracleProperty({
  id: "safeRedirect: stays in the app",
  owns: ["src/linking/safeRedirect.ts#safeRedirect"],
  // A value with another host is rejected before the router is asked about its path.
  work: { ratio: 1 },
  law: {
    statement:
      "For every value and every route tree, safeRedirect returns `/` for a value that is not a string starting with one slash, and otherwise `/` or a string that starts with exactly one slash and no backslash after it, whose path the route tree matched, and that safeRedirect returns unchanged when given again.",
    authority:
      'safeRedirect JSDoc (src/linking/safeRedirect.ts): "A `redirect` search param comes from a URL anyone can open, so it must never point at another app or a page outside the route tree"; apps/docs/content/docs/(framework)/features/auth.mdx.',
    limits: "The router is a stand-in that matches by first segment.",
  },
  histories: {
    arbitrary,
    runs: 500,
    fixedSeeds: [20261208],
    states: ["dot segment before //"],
    constructed: [
      {
        name: "a dot segment before a double slash, under a catch-all route",
        enters: ["dot segment before //"],
        build: (generated: History): History => ({
          ...generated,
          pieces: [".", "//", "evil.com"],
          slash: true,
          other: -1,
          splat: true,
        }),
      },
    ],
  },
  model: () => null,
  driver,
  check,
  calibrations: [
    {
      name: "a protocol-relative href comes back",
      law: "stays in the app",
      history: { constructed: "a dot segment before a double slash, under a catch-all route" },
      corrupt: (trace) => trace.map((o) => (o.checkpoint === "result" ? { ...o, value: "//evil.com" } : o)),
    },
  ],
});

interface Href {
  segments: string[];
  query: string;
  hash: string;
}

const SEGMENT_CHARS = "abcXYZ019-._~!$&'()*+,;=:@".split("");
const hrefArbitrary: fc.Arbitrary<Href> = fc.record({
  segments: fc.array(fc.string({ unit: fc.constantFrom(...SEGMENT_CHARS), minLength: 1, maxLength: 5 }), {
    maxLength: 3,
  }),
  query: fc.constantFrom("", "?x=1", "?a=b&c=%20d", "?x=1?y"),
  hash: fc.constantFrom("", "#top", "#a/b"),
});

/** A canonical app href: no dot segments, so URL parsing leaves it as written. */
function href(history: Href): string {
  const segments = history.segments.filter((segment) => segment !== "." && segment !== "..");
  return `/${["settings", ...segments].join("/")}${history.query}${history.hash}`;
}

oracleProperty({
  id: "safeRedirect: keeps an app href",
  owns: ["src/linking/safeRedirect.ts#safeRedirect"],
  law: {
    statement:
      "For every href of URL-safe path segments that the route tree matches, with an optional query and fragment, safeRedirect returns it unchanged.",
    authority:
      'safeRedirect JSDoc (src/linking/safeRedirect.ts): "`value` when it is an app href that matches a route"; apps/docs/content/docs/reference/kit.mdx.',
    limits:
      "Dot segments, characters URL parsing encodes, and an empty `?` or `#` (which URL parsing drops) are not generated here; the first law covers them.",
  },
  histories: { arbitrary: hrefArbitrary, runs: 200, fixedSeeds: [20261208] },
  model: (history) => href(history),
  driver: (history, observe) => observe("result", safeRedirect(router(false, []), href(history))),
  check: (_history, observations, expected) => {
    const result = observations.find((o) => o.checkpoint === "result")?.value;
    return result === expected
      ? pass
      : violation("result", "the href changed", "keeps an app href", { actual: result, expected });
  },
  calibrations: [
    {
      name: "the fragment is dropped",
      law: "keeps an app href",
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "result" ? { ...o, value: `${String(o.value).split("#")[0]}#x` } : o)),
    },
  ],
});
