import type { MarkdownRun } from "./Markdown.nitro";

export function literal(text: string, code = false): MarkdownRun {
  return { text, code, bold: false, italic: false, strike: false, link: "" };
}

// Deliberately narrower than URL parsers. No credentials, whitespace, or implicit schemes.
function safeLink(target: string) {
  return /^https?:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?(?:[/?#][^\s\\<>"]*)?$/i.test(target) &&
    !/[\p{Cc}\p{Cf}]/u.test(target)
    ? target
    : "";
}

// Match atomic code and links first. Pair emphasis marks before emitting runs so an
// unfinished opener remains visible, without recursively rescanning its suffix.
export function inline(text: string, header = false): MarkdownRun[] {
  const tokens = /\\[\\`*_~[\]()|]|`([^`]+)`|\[([^[\]]+)\]\(([^()\s]+)\)|\*{1,3}|_{1,3}|~~/g;
  const parts: MarkdownRun[] = [];
  const open = new Map<string, number>();
  let from = 0;
  for (const match of text.matchAll(tokens)) {
    const [token, code, label, target] = match;
    const index = match.index;
    if (from < index) parts.push(literal(text.slice(from, index)));
    from = index + token.length;
    if (token.startsWith("\\")) parts.push(literal(token.slice(1)));
    else if (code !== undefined) parts.push(literal(code, true));
    else if (label !== undefined && target !== undefined) parts.push({ ...literal(label), link: safeLink(target) });
    else {
      const start = open.get(token);
      const word = (i: number) => /[\p{L}\p{N}]/u.test(text[i] ?? "");
      if (start !== undefined && !/\s/.test(text[index - 1]!) && !(token.startsWith("_") && word(from))) {
        parts[start]!.text = "";
        open.delete(token);
        for (let i = start + 1; i < parts.length; i++) {
          const part = parts[i]!;
          if (token === "~~") part.strike = true;
          else {
            if (token.length >= 2) part.bold = true;
            if (token.length !== 2) part.italic = true;
          }
        }
      } else {
        if (from < text.length && !/\s/.test(text[from]!) && !(token.startsWith("_") && word(index - 1)))
          open.set(token, parts.length);
        parts.push(literal(token));
      }
    }
  }
  if (from < text.length) parts.push(literal(text.slice(from)));
  if (header) for (const part of parts) part.bold = true;
  return parts.filter((part) => part.text);
}
