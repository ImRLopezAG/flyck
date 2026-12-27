/**
 * A minimal XML property list reader and writer, so `setup` edits Info.plist and entitlements
 * as values rather than as text. It writes Xcode's own layout, so a file Xcode wrote reads back
 * unchanged.
 */
export type PlistValue =
  | string
  | number
  | boolean
  | PlistValue[]
  | { [key: string]: PlistValue }
  | { readonly kind: "integer" | "real" | "date" | "data"; readonly text: string };

const HEADER = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
`;

const decode = (text: string) =>
  text.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[\da-fA-F]+);/g, (_, name: string) =>
    name.startsWith("#x")
      ? String.fromCodePoint(Number.parseInt(name.slice(2), 16))
      : name.startsWith("#")
        ? String.fromCodePoint(Number(name.slice(1)))
        : name === "lt"
          ? "<"
          : name === "gt"
            ? ">"
            : name === "amp"
              ? "&"
              : name === "quot"
                ? '"'
                : "'",
  );
const encode = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function parsePlist(xml: string): PlistValue {
  const tokens = [
    ...xml.matchAll(/<(\/?)([a-zA-Z]+)(?:\s[^>]*?)?(\/?)>|<\?[^>]*\?>|<!DOCTYPE[^>]*>|<!--[\s\S]*?-->|([^<]+)/g),
  ];
  let index = 0;
  const next = () => tokens[index++];
  /** Skips whitespace, comments and declarations between elements. */
  const skipText = () => {
    for (let token = tokens[index]; token !== undefined; token = tokens[++index]) {
      const blank = token[4] !== undefined && token[4].trim() === "";
      const markup = token[2] === undefined && token[4] === undefined;
      if (!blank && !markup) return;
    }
  };
  const text = (tag: string) => {
    let value = "";
    for (let token = next(); token !== undefined; token = next()) {
      if (token[2] === tag && token[1] === "/") return decode(value);
      if (token[4] !== undefined) value += token[4];
    }
    throw new Error(`Unclosed <${tag}> in property list.`);
  };
  const value = (): PlistValue => {
    skipText();
    const token = next();
    if (token === undefined || token[2] === undefined) throw new Error("Malformed property list.");
    const [, , tag, selfClosing] = token;
    if (selfClosing === "/") {
      if (tag === "true") return true;
      if (tag === "false") return false;
      if (tag === "dict") return {};
      if (tag === "array") return [];
      if (tag === "string") return "";
      throw new Error(`Unexpected <${tag}/> in property list.`);
    }
    if (tag === "string") return text("string");
    if (tag === "integer" || tag === "real" || tag === "date" || tag === "data") return { kind: tag, text: text(tag) };
    if (tag === "array") {
      const items: PlistValue[] = [];
      for (;;) {
        skipText();
        if (tokens[index]?.[2] === "array" && tokens[index]?.[1] === "/") {
          index++;
          return items;
        }
        items.push(value());
      }
    }
    if (tag === "dict") {
      // Keys come from the file, so a key such as `__proto__` must land as an ordinary entry.
      const dict: Record<string, PlistValue> = Object.create(null);
      for (;;) {
        skipText();
        const key = next();
        if (key?.[2] === "dict" && key[1] === "/") return dict;
        if (key?.[2] !== "key") throw new Error("Expected <key> in property list dictionary.");
        dict[text("key")] = value();
      }
    }
    throw new Error(`Unsupported <${tag}> in property list.`);
  };
  while (index < tokens.length && tokens[index]![2] !== "plist") index++;
  index++;
  return value();
}

function write(value: PlistValue, depth: number): string {
  const indent = "\t".repeat(depth);
  if (typeof value === "string") return `${indent}<string>${encode(value)}</string>\n`;
  if (typeof value === "boolean") return `${indent}<${value}/>\n`;
  if (typeof value === "number") {
    const tag = Number.isInteger(value) ? "integer" : "real";
    return `${indent}<${tag}>${value}</${tag}>\n`;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return `${indent}<array/>\n`;
    return `${indent}<array>\n${value.map((item) => write(item, depth + 1)).join("")}${indent}</array>\n`;
  }
  if ("kind" in value && typeof value.kind === "string" && "text" in value && Object.keys(value).length === 2) {
    const scalar = value as { kind: string; text: string };
    return `${indent}<${scalar.kind}>${encode(scalar.text)}</${scalar.kind}>\n`;
  }
  const entries = Object.entries(value);
  if (entries.length === 0) return `${indent}<dict/>\n`;
  const body = entries.map(([key, item]) => `${indent}\t<key>${encode(key)}</key>\n${write(item, depth + 1)}`).join("");
  return `${indent}<dict>\n${body}${indent}</dict>\n`;
}

export function writePlist(value: PlistValue): string {
  return `${HEADER}${write(value, 0)}</plist>\n`;
}
