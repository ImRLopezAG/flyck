import type { LayoutLength, ResolveEnv } from "./types";

/** Splits at top-level separators, outside parentheses and quotes. A space separator splits on any whitespace run. */
export function splitTopLevel(text: string, separator: " " | "," | "/" | ";"): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  let current = "";
  for (const char of text) {
    if (quote !== null) {
      current += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth++;
    else if (char === ")") depth--;
    const splits = separator === " " ? /\s/.test(char) : char === separator;
    if (depth === 0 && splits) {
      if (separator !== " " || current !== "") parts.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim() !== "" || separator !== " ") parts.push(current.trim());
  return parts;
}

/** Comma-separated function arguments. */
export const splitArgs = (body: string) => splitTopLevel(body, ",");

/** Index of the parenthesis closing the one at `open`, or -1. */
export function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    if (text[index] === "(") depth++;
    else if (text[index] === ")" && --depth === 0) return index;
  }
  return -1;
}

/** Names of the custom properties a value reads. */
export function varNames(value: string): string[] {
  return [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1]!);
}

/**
 * Replaces each `var()` with its value or fallback. Returns null when a variable has neither,
 * which CSS treats as invalid at computed-value time. Pass the property's name when computing
 * its own definition so a fallback inside a cycle cannot make the definition valid.
 */
export function substituteVars(
  value: string,
  lookup: (name: string) => string | undefined,
  definition?: string,
): string | null {
  if (!value.includes("var(")) return value;
  // A fallback inside a cyclic definition cannot make that definition valid. Include fallback
  // references in the dependency graph, just as CSS custom-property cycle detection does.
  const cyclic = new Map<string, boolean>();
  const isCyclic = (name: string) => {
    const cached = cyclic.get(name);
    if (cached !== undefined) return cached;
    const seen = new Set<string>();
    const pending = [name];
    let result = false;
    while (pending.length > 0 && !result) {
      const current = pending.pop()!;
      if (seen.has(current)) continue;
      seen.add(current);
      for (const next of varNames(lookup(current) ?? "")) {
        if (next === name) result = true;
        else pending.push(next);
      }
    }
    cyclic.set(name, result);
    return result;
  };
  if (definition !== undefined && isCyclic(definition)) return null;

  // A substitution can fail at one depth and still fit within the limit at a shallower depth.
  const substitutions = new Map<number, Map<string, string | null>>();
  const resolveVariable = (name: string, level: number): string | null => {
    if (level > 16) return null;
    let atLevel = substitutions.get(level);
    if (atLevel === undefined) {
      atLevel = new Map();
      substitutions.set(level, atLevel);
    }
    const cached = atLevel.get(name);
    if (cached !== undefined) return cached;
    const raw = lookup(name);
    // A value with no reference of its own cannot be part of a cycle.
    const result =
      raw === undefined || raw.trim() === "initial" || (raw.includes("var(") && isCyclic(name))
        ? null
        : replace(raw, level);
    atLevel.set(name, result);
    return result;
  };
  const replace = (text: string, level: number): string | null => {
    if (level > 16) return null;
    let result = text;
    for (let start = result.indexOf("var("); start !== -1; start = result.indexOf("var(", start)) {
      const end = closingParen(result, start + 3);
      if (end === -1) return null;
      const [name = "", ...rest] = splitArgs(result.slice(start + 4, end));
      const fallback = rest.length > 0 ? rest.join(", ") : undefined;
      let replacement = resolveVariable(name.trim(), level + 1);
      if (replacement === null && fallback !== undefined) replacement = replace(fallback, level + 1);
      if (replacement === null) return null;
      result = result.slice(0, start) + replacement + result.slice(end + 1);
      start += replacement.length;
    }
    return result;
  };
  return replace(value, 0);
}

type Unit = "px" | "%" | "" | "deg" | "s";
interface Quantity {
  value: number;
  unit: Unit;
}

const ROOT_FONT_SIZE = 16;

function quantity(token: string): Quantity | null {
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i.exec(token);
  if (match === null) return null;
  const value = Number(match[1]);
  switch (match[2]!.toLowerCase()) {
    case "":
      return { value, unit: "" };
    case "px":
    case "pt":
    case "dp":
      return { value, unit: "px" };
    case "rem":
    case "em":
      return { value: value * ROOT_FONT_SIZE, unit: "px" };
    case "%":
      return { value, unit: "%" };
    case "deg":
      return { value, unit: "deg" };
    case "rad":
      return { value: (value * 180) / Math.PI, unit: "deg" };
    case "turn":
      return { value: value * 360, unit: "deg" };
    case "grad":
      return { value: value * 0.9, unit: "deg" };
    case "s":
      return { value, unit: "s" };
    case "ms":
      return { value: value / 1000, unit: "s" };
    default:
      return null;
  }
}

/** A tiny calc() evaluator: + - * / over quantities, and min(), max(), clamp(), env(). */
class Expression {
  private index = 0;
  constructor(
    private readonly text: string,
    private readonly env: ResolveEnv,
  ) {}

  parse(): Quantity | null {
    const result = this.sum();
    this.space();
    return this.index === this.text.length ? result : null;
  }

  private space() {
    while (/\s/.test(this.text[this.index] ?? "")) this.index++;
  }

  private sum(): Quantity | null {
    let left = this.product();
    for (;;) {
      this.space();
      const op = this.text[this.index];
      if (left === null || (op !== "+" && op !== "-")) return left;
      this.index++;
      const right = this.product();
      if (right === null) return null;
      left = combine(left, right, op === "+" ? 1 : -1);
    }
  }

  private product(): Quantity | null {
    let left = this.atom();
    for (;;) {
      this.space();
      const op = this.text[this.index];
      if (left === null || (op !== "*" && op !== "/")) return left;
      this.index++;
      const right = this.atom();
      if (right === null) return null;
      if (op === "*") {
        if (left.unit !== "" && right.unit !== "") return null;
        left = { value: left.value * right.value, unit: left.unit === "" ? right.unit : left.unit };
      } else {
        if (right.unit !== "" || right.value === 0) return null;
        left = { value: left.value / right.value, unit: left.unit };
      }
    }
  }

  private atom(): Quantity | null {
    this.space();
    const rest = this.text.slice(this.index);
    const fn = /^([a-z-]*)\(/i.exec(rest);
    if (fn !== null) {
      const open = this.index + fn[1]!.length;
      const close = closingParen(this.text, open);
      if (close === -1) return null;
      const body = this.text.slice(open + 1, close);
      this.index = close + 1;
      return this.call(fn[1]!.toLowerCase(), body);
    }
    const token = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?[a-z%]*/i.exec(rest);
    if (token === null) return null;
    this.index += token[0].length;
    return quantity(token[0]);
  }

  private call(name: string, body: string): Quantity | null {
    if (name === "env") {
      const [variable = "", fallback] = splitArgs(body);
      const side = /^safe-area-inset-(top|right|bottom|left)$/.exec(variable.trim())?.[1];
      const inset = side === undefined ? undefined : this.env.safeArea?.[side as "top"];
      if (inset !== undefined) return { value: inset, unit: "px" };
      return fallback === undefined ? { value: 0, unit: "px" } : new Expression(fallback, this.env).parse();
    }
    const args = splitArgs(body).map((arg) => new Expression(arg, this.env).parse());
    if (args.some((arg) => arg === null)) return null;
    const values = args as Quantity[];
    const unit = values.find((arg) => arg.unit !== "")?.unit ?? "";
    if (values.some((arg) => arg.unit !== "" && arg.unit !== unit && arg.value !== 0)) return null;
    const numbers = values.map((arg) => arg.value);
    switch (name) {
      case "":
      case "calc":
        return values.length === 1 ? values[0]! : null;
      case "min":
        return { value: Math.min(...numbers), unit };
      case "max":
        return { value: Math.max(...numbers), unit };
      case "clamp":
        return numbers.length === 3 ? { value: Math.max(numbers[0]!, Math.min(numbers[1]!, numbers[2]!)), unit } : null;
      default:
        return null;
    }
  }
}

function combine(left: Quantity, right: Quantity, sign: 1 | -1): Quantity | null {
  // A bare zero mixes with any unit, as `0` does in CSS lengths.
  const unit = left.unit === "" && left.value === 0 ? right.unit : left.unit;
  if (right.unit !== unit && !(right.unit === "" && right.value === 0)) return null;
  return { value: left.value + sign * right.value, unit };
}

/** Evaluates a numeric CSS value into a quantity. */
export function evaluate(text: string, env: ResolveEnv = {}): Quantity | null {
  return new Expression(text.trim(), env).parse();
}

/** A length in points or a percentage. */
export function parseLength(text: string, env: ResolveEnv = {}): LayoutLength | null {
  const result = evaluate(text, env);
  if (result === null) return null;
  if (result.unit === "%") return `${round(result.value)}%`;
  if (result.unit === "px" || (result.unit === "" && result.value === 0)) return round(result.value);
  return null;
}

/** A plain number, or a percentage as a fraction. */
export function parseNumber(text: string, env: ResolveEnv = {}): number | null {
  const result = evaluate(text, env);
  if (result === null) return null;
  if (result.unit === "") return result.value;
  return result.unit === "%" ? result.value / 100 : null;
}

export function parseAngle(text: string): number | null {
  const result = evaluate(text);
  if (result === null) return null;
  return result.unit === "deg" || (result.unit === "" && result.value === 0) ? round(result.value) : null;
}

export function parseTime(text: string): number | null {
  const result = evaluate(text);
  return result !== null && (result.unit === "s" || result.value === 0) ? result.value : null;
}

/** Rounds away floating-point noise from rem and calc() arithmetic. */
export const round = (value: number) => Math.round(value * 1e4) / 1e4;
