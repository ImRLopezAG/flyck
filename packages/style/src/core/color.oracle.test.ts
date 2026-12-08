/*
This oracle owns `parseColor`'s promise that a CSS colour Nitro UI can show reads as the
`0xRRGGBBAA` it spells, and anything else as `null`, checked on the value `parseColor(text)`
returns. It owns `src/core/color.ts#parseColor`, which every `color`, `backgroundColor` and border
colour in a class or style object goes through.

```ts
parseColor("#f00") // → 0xff0000ff: each hex digit doubled, alpha ff
parseColor("rgb(255 0 0 / 50%)") // → 0xff000080
parseColor("hsl(100grad 100% 50%)") // → the same colour as hsl(90deg 100% 50%)
parseColor("constructor") // → null: not a colour
```

Where is it easy to get wrong? The units and names: a hue may be written in `deg`, `grad`, `rad`
or `turn`, and `grad` ends with `rad`; a named colour is looked up in an object, where words such
as `constructor` are keys too.

Law "hex": for every 3, 4, 6 or 8 hex digits in any case, `parseColor("#" + digits)` is the
digits read as CSS Color 4 §5.2 reads them (short forms doubled, alpha `ff` when absent).
Law "rgb": for every red, green and blue channel written as a number from 0 to 255 or a
percentage, and an optional alpha written as a number from 0 to 1 or a percentage, in the comma
or the space-and-slash syntax, under `rgb` or `rgba`, the result packs each channel rounded
(CSS Color 4 §5.1). Law "hsl": for every hue written in `deg`, `grad`, `rad`, `turn` or with no
unit, and saturation and lightness percentages, `hsl(...)` is the sRGB colour CSS Color 4 §7.1's
`hslToRgb` gives for the hue in degrees (an angle per CSS Values 4 §7.1: 400grad, 2π rad and 1turn
are each 360deg), within one step per channel for rounding. Law "names and junk": for every
named colour in the table, in any case and with surrounding spaces, the result is its CSS value;
for every other word, including keys an object inherits (`constructor`, `__proto__`), and for a
colour function with the wrong number of channels, the result is `null`. All rest on
`parseColor`'s JSDoc, "Parses a CSS colour into `0xRRGGBBAA`, or returns null when Nitro UI cannot
show it", and the CSS specs it implements. When a law breaks, an app shows a different colour
than its style says, or a style object holds a function where a colour should be.

The model computes each expected colour from the generated channels, with the CSS spec's formulas,
sharing no code with production. The histories pick a form (hex, rgb, hsl, a name, a non-colour
word, or a function with too few or too many channels) and its values. Constructed histories reach
a `grad` hue and an inherited object key every run. The driver renders the text, calls
`parseColor`, and observes the result; the check compares it with the model, channel by channel.

Limits: `color-mix()`, `oklab()` and `oklch()` are not generated, so their results are not
checked; nor are channels outside their range, `none` outside rgb's first channel and hsl's saturation, or numbers in
exponent form. `color-mix()` departs from CSS Color 5 §2.1 where nothing here decides which it
owes: two 0% weights give `transparent` where the spec makes the function invalid, and weights
outside 0..100% are used where the spec makes them invalid.
*/
import fc from "fast-check";
import { differs, oracleProperty, pass, violation, type Observation } from "@tanstack/oracles";
import { parseColor } from "./color";

/** CSS Color 4 §6.1 values for the names Nitro UI's table holds, and one it leaves out. */
const NAMES: Record<string, number> = {
  transparent: 0x00000000,
  black: 0x000000ff,
  white: 0xffffffff,
  red: 0xff0000ff,
  green: 0x008000ff,
  blue: 0x0000ffff,
  yellow: 0xffff00ff,
  orange: 0xffa500ff,
  purple: 0x800080ff,
  gray: 0x808080ff,
  grey: 0x808080ff,
  silver: 0xc0c0c0ff,
  pink: 0xffc0cbff,
  cyan: 0x00ffffff,
  aqua: 0x00ffffff,
  magenta: 0xff00ffff,
  fuchsia: 0xff00ffff,
  lime: 0x00ff00ff,
  navy: 0x000080ff,
  teal: 0x008080ff,
  maroon: 0x800000ff,
  olive: 0x808000ff,
  rebeccapurple: -1, // a CSS name Nitro UI's table leaves out: expected null
};
/** Text that is not a colour Nitro UI can show. */
const JUNK = [
  "constructor",
  "__proto__",
  "tostring",
  "hasownproperty",
  "colour",
  "inherit",
  "",
  "#ggg",
  "#12345",
  "#",
  "rgb(a, 0, 0)",
  "rgb(0 x 0)",
  "rgb(0 0 0 / x)",
  "hsl(x 10% 10%)",
  "hsl(10 x 10%)",
  "hsl(10 10% x)",
  "foo(1 2 3)",
  "rgb(1 2 3",
  "rgb 1 2 3",
];

/** One generated colour: `kind` picks the form, and the form reads only its own fields. */
interface History {
  kind: "hex" | "rgb" | "hsl" | "name" | "junk" | "count";
  /** Eight hex digits, of which `hexLength` are used. */
  hex: string;
  hexLength: 3 | 4 | 6 | 8;
  channels: [number, number, number];
  percent: [boolean, boolean, boolean];
  /** Whether rgb's first channel or hsl's saturation is written `none`, which is zero (CSS Color 4 §4.4). */
  none: boolean;
  /** Alpha in hundredths, or none. */
  alpha: number | undefined;
  alphaPercent: boolean;
  comma: boolean;
  fn: "rgb" | "rgba" | "hsl" | "hsla";
  /** The hue in steps of 9 degrees, a whole number of gradians. */
  hueStep: number;
  unit: "" | "deg" | "grad" | "rad" | "turn";
  s: number;
  l: number;
  name: string;
  upper: boolean;
  pad: boolean;
  word: string;
  /** A wrong channel count for a colour function. */
  count: 0 | 1 | 2 | 5 | 6;
}

const arbitrary: fc.Arbitrary<History> = fc.record({
  kind: fc.constantFrom("hex", "rgb", "hsl", "name", "junk", "count"),
  hex: fc.string({ unit: fc.constantFrom(..."0123456789abcdefABCDEF".split("")), minLength: 8, maxLength: 8 }),
  hexLength: fc.constantFrom(3, 4, 6, 8),
  channels: fc.tuple(fc.nat(255), fc.nat(255), fc.nat(255)),
  percent: fc.tuple(fc.boolean(), fc.boolean(), fc.boolean()),
  none: fc.boolean(),
  alpha: fc.option(fc.nat(100), { nil: undefined }),
  alphaPercent: fc.boolean(),
  comma: fc.boolean(),
  fn: fc.constantFrom("rgb", "rgba", "hsl", "hsla"),
  hueStep: fc.integer({ min: 0, max: 79 }),
  unit: fc.constantFrom("", "deg", "grad", "rad", "turn"),
  s: fc.nat(100),
  l: fc.nat(100),
  name: fc.constantFrom(...Object.keys(NAMES)),
  upper: fc.boolean(),
  pad: fc.boolean(),
  word: fc.constantFrom(...JUNK),
  count: fc.constantFrom(0, 1, 2, 5, 6),
});

function angle(degrees: number, unit: string): string {
  if (unit === "grad") return `${(degrees * 10) / 9}grad`;
  if (unit === "rad") return `${(degrees * Math.PI) / 180}rad`;
  if (unit === "turn") return `${degrees / 360}turn`;
  return `${degrees}${unit}`;
}

function render(history: History): string {
  switch (history.kind) {
    case "hex":
      return `#${history.hex.slice(0, history.hexLength)}`;
    case "rgb": {
      const parts = history.channels.map((value, index) =>
        index === 0 && history.none
          ? "none"
          : history.percent[index]
            ? `${Math.round((value / 255) * 100)}%`
            : String(value),
      );
      const alpha =
        history.alpha === undefined
          ? undefined
          : history.alphaPercent
            ? `${history.alpha}%`
            : String(history.alpha / 100);
      const fn = history.fn.startsWith("hsl") ? history.fn.replace("hsl", "rgb") : history.fn;
      if (history.comma) return `${fn}(${[...parts, ...(alpha === undefined ? [] : [alpha])].join(", ")})`;
      return `${fn}(${parts.join(" ")}${alpha === undefined ? "" : ` / ${alpha}`})`;
    }
    case "hsl":
      return `${history.fn.startsWith("hsl") ? history.fn : "hsl"}(${angle(history.hueStep * 9, history.unit)} ${history.none ? "none" : `${history.s}%`} ${history.l}%${
        history.alpha === undefined ? "" : ` / ${history.alpha}%`
      })`;
    case "name": {
      const name = history.upper ? history.name.toUpperCase() : history.name;
      return history.pad ? `  ${name}\t` : name;
    }
    case "junk":
      return history.word;
    case "count":
      return `${history.fn.slice(0, 3)}(${Array.from({ length: history.count }, (_, index) => index * 10).join(" ")})`;
  }
}

/** Expected `[r, g, b, a]` bytes and the rounding tolerance, or null. */
type Expected = { bytes: [number, number, number, number]; tolerance: number } | null;

/** CSS Color 4 §7.1, sample code `hslToRgb`, with s and l in 0..1. */
function hslToRgb(hue: number, s: number, l: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

function model(history: History): Expected {
  switch (history.kind) {
    case "hex": {
      const d = history.hex.slice(0, history.hexLength).toLowerCase();
      const full =
        d.length <= 4
          ? d
              .split("")
              .map((c) => c + c)
              .join("")
          : d;
      const withAlpha = full.length === 6 ? `${full}ff` : full;
      const bytes = [0, 2, 4, 6].map((i) => parseInt(withAlpha.slice(i, i + 2), 16));
      return { bytes: bytes as [number, number, number, number], tolerance: 0 };
    }
    case "rgb": {
      const channel = (value: number, index: number) =>
        history.percent[index] ? (Math.round((value / 255) * 100) / 100) * 255 : value;
      const rgb = history.channels.map((value, index) =>
        index === 0 && history.none ? 0 : Math.round(channel(value, index)),
      );
      const alpha = history.alpha === undefined ? 255 : Math.round((history.alpha / 100) * 255);
      return { bytes: [rgb[0]!, rgb[1]!, rgb[2]!, alpha], tolerance: 0 };
    }
    case "hsl": {
      const [r, g, b] = hslToRgb(history.hueStep * 9, history.none ? 0 : history.s / 100, history.l / 100).map(
        Math.round,
      );
      const alpha = history.alpha === undefined ? 255 : Math.round((history.alpha / 100) * 255);
      return { bytes: [r!, g!, b!, alpha], tolerance: 1 };
    }
    case "name": {
      const value = NAMES[history.name]!;
      if (value < 0) return null;
      return { bytes: [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255], tolerance: 0 };
    }
    case "junk":
    case "count":
      return null;
  }
}

function driver(history: History, observe: (checkpoint: string, value: unknown) => void): void {
  if (history.kind === "hsl" && history.unit === "grad") observe("reach", "grad hue");
  if (history.kind === "junk" && history.word in {}) observe("reach", "inherited object key");
  let value: unknown;
  try {
    value = parseColor(render(history));
  } catch (error) {
    observe("parsed", `threw: ${String(error)}`);
    return;
  }
  observe(
    "parsed",
    typeof value === "number"
      ? [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]
      : value === null
        ? null
        : `not a colour: ${typeof value}`,
  );
}

function check(law: string) {
  return (_history: History, observations: readonly Observation[], expected: Expected) => {
    const parsed = observations.find((observation) => observation.checkpoint === "parsed")?.value;
    if (expected === null || !Array.isArray(parsed))
      return differs("parsed", law, parsed, expected?.bytes ?? null) ?? pass;
    const off = expected.bytes.some((byte, index) => Math.abs(byte - (parsed[index] as number)) > expected.tolerance);
    return off
      ? violation("parsed", `channels differ by more than ${expected.tolerance}`, law, {
          actual: parsed,
          expected: expected.bytes,
        })
      : pass;
  };
}

const constructed = [
  {
    name: "a hue in gradians",
    enters: ["grad hue"],
    build: (generated: History): History => ({
      ...generated,
      kind: "hsl",
      hueStep: 10,
      unit: "grad",
      s: 100,
      l: 50,
      alpha: undefined,
    }),
  },
  {
    name: "an inherited object key",
    enters: ["inherited object key"],
    build: (generated: History): History => ({ ...generated, kind: "junk", word: "constructor" }),
  },
];

oracleProperty({
  id: "parseColor: CSS colours",
  owns: ["src/core/color.ts#parseColor"],
  law: {
    statement:
      "For every hex colour, rgb()/rgba() and hsl() colour Nitro UI supports, and every named colour in its table, parseColor returns the 0xRRGGBBAA CSS Color 4 gives; for any other word or a function with the wrong channel count, it returns null.",
    authority:
      'parseColor JSDoc (src/core/color.ts): "Parses a CSS colour into `0xRRGGBBAA`, or returns null when Nitro UI cannot show it"; CSS Color 4 §5.1, §5.2, §7.1; CSS Values 4 §7.1 (angle units).',
    limits:
      "color-mix(), oklab() and oklch() are not generated; nor are out-of-range channels, `none` outside rgb's first channel and hsl's saturation, or exponent numbers.",
  },
  histories: {
    arbitrary,
    runs: 800,
    fixedSeeds: [20261208],
    states: ["grad hue", "inherited object key"],
    constructed,
  },
  model: (history) => model(history),
  driver,
  check: check("CSS colours"),
  calibrations: [
    {
      name: "a gradian hue read as radians",
      law: "CSS colours",
      history: { constructed: "a hue in gradians" },
      corrupt: (trace) =>
        trace.map((observation) =>
          observation.checkpoint === "parsed" ? { ...observation, value: [255, 0, 129, 255] } : observation,
        ),
    },
    {
      name: "an object key read as a colour",
      law: "CSS colours",
      history: { constructed: "an inherited object key" },
      corrupt: (trace) =>
        trace.map((observation) =>
          observation.checkpoint === "parsed" ? { ...observation, value: "not a colour: function" } : observation,
        ),
    },
  ],
});
