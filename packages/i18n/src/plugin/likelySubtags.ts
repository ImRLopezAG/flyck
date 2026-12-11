import { runInThisContext } from "node:vm";
import MagicString from "magic-string";
import type { Plugin } from "rolldown";

// `@formatjs/intl-getcanonicallocales/index.js` holds CLDR's likely-subtags table as an object
// literal of about 7,900 entries: 179 KiB of `main.js` and 207 KiB of `main.hbc`, the largest part
// of the Intl polyfills. `Intl.Locale#maximize`, `#minimize` and the canonicalizer read it with
// keyed lookups only. This rewrites the literal as a packed string that is decoded, with the same
// keys, values and key order, the first time anything reads the table.

/** The formatjs module the table lives in, under any package manager's layout. */
export const CANONICAL_LOCALES_INDEX = /[\\/]@formatjs[\\/]intl-getcanonicallocales[\\/]index\.js$/;

const LITERAL = /const likelySubtags = (\{\n[\s\S]*?\n\});\n/;

// Code characters for the `Script-Region` suffix of a `lang` → `lang-Script-Region` entry: printable
// ASCII except lowercase letters (which spell the next key) and the separators below. The most
// frequent suffixes take one character; the rest take a prefix character and one more.
const CODES = Array.from({ length: 94 }, (_, index) => String.fromCharCode(33 + index))
  .filter((char) => !/[a-z~=;\\"'`,]/.test(char))
  .join("");
const PREFIXES = 9;
const SINGLE = CODES.length - PREFIXES;
const CAPACITY = SINGLE + PREFIXES * CODES.length;

export interface PackedTable {
  /** `Script-Region` suffixes, comma-separated, most frequent first. */
  readonly suffixes: string;
  /**
   * The entries in the table's order. `key` + code is `key` → `key-<suffix>`; `~key=value;` is any
   * other entry.
   */
  readonly entries: string;
}

const REGULAR_KEY = /^[a-z]+$/;
const SAFE = /^[^~=;]+$/;

/** Packs the table, or returns undefined when it has an entry this format cannot hold. */
export function packLikelySubtags(table: Readonly<Record<string, string>>): PackedTable | undefined {
  const entries = Object.entries(table);
  const suffixOf = ([key, value]: [string, string]) =>
    REGULAR_KEY.test(key) && value.startsWith(`${key}-`) && !value.includes(",")
      ? value.slice(key.length + 1)
      : undefined;
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const suffix = suffixOf(entry);
    if (suffix !== undefined) counts.set(suffix, (counts.get(suffix) ?? 0) + 1);
  }
  if (counts.size > CAPACITY) return undefined;
  const suffixes = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || (a < b ? -1 : 1));
  const codes = new Map(
    suffixes.map((suffix, index) => [
      suffix,
      index < SINGLE
        ? CODES[index]!
        : CODES[SINGLE + Math.floor((index - SINGLE) / CODES.length)]! + CODES[(index - SINGLE) % CODES.length]!,
    ]),
  );
  let packed = "";
  for (const entry of entries) {
    const [key, value] = entry;
    if (key === "__proto__") return undefined;
    const suffix = suffixOf(entry);
    if (suffix !== undefined) packed += key + codes.get(suffix)!;
    else if (SAFE.test(key) && SAFE.test(value)) packed += `~${key}=${value};`;
    else return undefined;
  }
  return { suffixes: suffixes.join(","), entries: packed };
}

/**
 * An expression for the table: a Proxy whose target is filled from the packed form on its first
 * operation, so every read, `hasOwnProperty` and `Object.keys` sees the original table. Without
 * Proxy it is decoded right away.
 */
export function renderLikelySubtags(packed: PackedTable): string {
  return `/* @__PURE__ */ (() => {
  const codes = ${JSON.stringify(CODES)};
  const fill = (table) => {
    const suffixes = ${JSON.stringify(packed.suffixes)}.split(",");
    const entries = ${JSON.stringify(packed.entries)};
    for (let index = 0; index < entries.length; ) {
      if (entries[index] === "~") {
        const equals = entries.indexOf("=", index);
        const end = entries.indexOf(";", equals);
        table[entries.slice(index + 1, equals)] = entries.slice(equals + 1, end);
        index = end + 1;
        continue;
      }
      let end = index;
      for (let code = entries.charCodeAt(end); code >= 97 && code <= 122; code = entries.charCodeAt(++end));
      const key = entries.slice(index, end);
      let suffix = codes.indexOf(entries[end]);
      if (suffix < ${SINGLE}) index = end + 1;
      else {
        suffix = ${SINGLE} + (suffix - ${SINGLE}) * codes.length + codes.indexOf(entries[end + 1]);
        index = end + 2;
      }
      table[key] = key + "-" + suffixes[suffix];
    }
    return table;
  };
  if (typeof Proxy !== "function") return fill({});
  const target = {};
  let filled = false;
  const handler = {};
  for (const trap of ["get", "set", "has", "deleteProperty", "defineProperty", "getOwnPropertyDescriptor", "ownKeys", "getPrototypeOf", "setPrototypeOf", "isExtensible", "preventExtensions"]) {
    const operation = Reflect[trap];
    handler[trap] = (table, ...args) => {
      if (!filled) {
        filled = true;
        fill(table);
      }
      return operation(table, ...args);
    };
  }
  return new Proxy(target, handler);
})()`;
}

/** Rewrites the module's table literal, or returns undefined when the module does not match. */
export function packCanonicalLocalesModule(
  code: string,
): { code: string; map: ReturnType<MagicString["generateMap"]> } | undefined {
  const match = LITERAL.exec(code);
  if (match === null) return undefined;
  let table: Record<string, string>;
  try {
    table = JSON.parse(match[1]!) as Record<string, string>;
  } catch {
    return undefined;
  }
  const packed = packLikelySubtags(table);
  if (packed === undefined) return undefined;
  const expression = renderLikelySubtags(packed);
  // The decoder must give back the table exactly, or the module stays as formatjs wrote it.
  const decoded = runInThisContext(`(${expression})`) as Record<string, string>;
  if (JSON.stringify(Object.entries(decoded)) !== JSON.stringify(Object.entries(table))) return undefined;
  const start = match.index + match[0].indexOf("{");
  const output = new MagicString(code);
  output.overwrite(start, start + match[1]!.length, expression);
  return { code: output.toString(), map: output.generateMap({ hires: "boundary" }) };
}

/** Packs formatjs's likely-subtags table wherever the app bundles it. */
export function likelySubtagsPlugin(): Plugin {
  return {
    name: "flyck:i18n-likely-subtags",
    transform: {
      filter: { id: CANONICAL_LOCALES_INDEX, code: "const likelySubtags = {" },
      handler(code) {
        return packCanonicalLocalesModule(code) ?? null;
      },
    },
  };
}
