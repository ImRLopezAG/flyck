// Markdown for assistant replies, parsed into blocks of styled runs that the native RichText view
// draws (Modules/TextMetrics). It reads a reply that is still streaming: an unclosed code fence is
// an open code block, and an unclosed inline mark stays literal until its closer arrives.

/** A stretch of text in one style. The same shape as the native module's `RichRun`. */
export interface MarkdownRun {
  text: string;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  /** Where a tap goes; "" for plain text. Only http, https and mailto targets are kept. */
  link: string;
}

export interface ListItem {
  /** "•" for a bullet, or the item's number with its dot. */
  marker: string;
  runs: MarkdownRun[];
}

export type MarkdownBlock =
  | { type: "heading"; level: number; runs: MarkdownRun[] }
  | { type: "paragraph"; runs: MarkdownRun[] }
  | { type: "quote"; runs: MarkdownRun[] }
  | { type: "list"; ordered: boolean; items: ListItem[] }
  | { type: "code"; language: string; code: string; closed: boolean }
  | { type: "rule" };

type Style = Pick<MarkdownRun, "bold" | "italic" | "strike">;
const PLAIN: Style = { bold: false, italic: false, strike: false };

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^ {0,3}([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}>\s?(.*)$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const ORDERED = /^\s*(\d{1,9})[.)]\s+(.*)$/;
const AUTOLINK = /^(?:https?:\/\/|www\.)[^\s<>"]+/i;
const LINK_TAIL = /[.,!?;:)\]}'"”’…]+$/;
const SAFE_LINK = /^(?:https?:\/\/|mailto:)/i;

const isSpace = (char: string | undefined) => char === undefined || /\s/.test(char);
const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);

function push(out: MarkdownRun[], text: string, style: Style, code = false, link = "") {
  if (text === "") return;
  const last = out[out.length - 1];
  if (
    last !== undefined &&
    last.bold === style.bold &&
    last.italic === style.italic &&
    last.strike === style.strike &&
    last.code === code &&
    last.link === link
  ) {
    last.text += text;
    return;
  }
  out.push({ text, ...style, code, link });
}

/** Where the emphasis mark opened at `from` closes, or -1. */
function closerOf(text: string, from: number, mark: string): number {
  for (let at = text.indexOf(mark, from); at !== -1; at = text.indexOf(mark, at + 1)) {
    if (isSpace(text[at - 1])) continue;
    // `_` closes only at a word's end, so snake_case_names stay whole.
    if (mark[0] === "_" && isWord(text[at + mark.length])) continue;
    // A single `*` or `_` is not half of a `**` or `__`.
    if (mark.length === 1 && (text[at + 1] === mark || text[at - 1] === mark)) continue;
    return at;
  }
  return -1;
}

/** The runs of one line or paragraph of inline Markdown. */
export function parseInline(text: string, style: Style = PLAIN, link = ""): MarkdownRun[] {
  const out: MarkdownRun[] = [];
  let plain = "";
  const flush = () => {
    push(out, plain, style, false, link);
    plain = "";
  };
  let i = 0;
  while (i < text.length) {
    const char = text[i]!;
    if (char === "\\" && i + 1 < text.length && /[\\`*_~[\]()#>+\-.!]/.test(text[i + 1]!)) {
      plain += text[i + 1];
      i += 2;
      continue;
    }
    if (char === "`") {
      const ticks = /^`+/.exec(text.slice(i))![0];
      const end = text.indexOf(ticks, i + ticks.length);
      if (end !== -1) {
        flush();
        let code = text.slice(i + ticks.length, end);
        if (code.length > 2 && code.startsWith(" ") && code.endsWith(" ")) code = code.slice(1, -1);
        push(out, code, style, true, link);
        i = end + ticks.length;
        continue;
      }
      plain += ticks;
      i += ticks.length;
      continue;
    }
    if (char === "[" && link === "") {
      const close = text.indexOf("](", i + 1);
      const end = close === -1 ? -1 : text.indexOf(")", close + 2);
      if (close !== -1 && end !== -1 && !text.slice(i + 1, close).includes("[")) {
        const target = text.slice(close + 2, end).trim();
        const label = text.slice(i + 1, close);
        flush();
        if (SAFE_LINK.test(target))
          for (const run of parseInline(label, style, target)) push(out, run.text, run, run.code, run.link);
        else for (const run of parseInline(label, style)) push(out, run.text, run, run.code, run.link);
        i = end + 1;
        continue;
      }
    }
    if (link === "" && (char === "h" || char === "w" || char === "H" || char === "W") && !isWord(text[i - 1])) {
      const match = AUTOLINK.exec(text.slice(i));
      if (match !== null) {
        const url = match[0].replace(LINK_TAIL, "");
        if (url.length > 4) {
          flush();
          push(out, url, style, false, /^www\./i.test(url) ? `https://${url}` : url);
          i += url.length;
          continue;
        }
      }
    }
    const mark =
      text.startsWith("**", i) || text.startsWith("__", i)
        ? text.slice(i, i + 2)
        : text.startsWith("~~", i)
          ? "~~"
          : char === "*" || char === "_"
            ? char
            : "";
    if (mark !== "" && !isSpace(text[i + mark.length]) && !(mark[0] === "_" && isWord(text[i - 1]))) {
      const end = closerOf(text, i + mark.length + 1, mark);
      if (end !== -1) {
        flush();
        const inner: Style =
          mark === "~~"
            ? { ...style, strike: true }
            : mark.length === 2
              ? { ...style, bold: true }
              : { ...style, italic: true };
        for (const run of parseInline(text.slice(i + mark.length, end), inner, link)) {
          push(out, run.text, run, run.code, run.link);
        }
        i = end + mark.length;
        continue;
      }
    }
    plain += char;
    i++;
  }
  flush();
  return out;
}

/** The blocks of a Markdown reply, complete or still streaming. */
export function parseMarkdown(text: string): MarkdownBlock[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];
  let quote: string[] = [];
  let list: { ordered: boolean; items: ListItem[] } | undefined;
  const flushParagraph = () => {
    if (paragraph.length > 0) blocks.push({ type: "paragraph", runs: parseInline(paragraph.join("\n")) });
    paragraph = [];
  };
  const flushQuote = () => {
    if (quote.length > 0) blocks.push({ type: "quote", runs: parseInline(quote.join("\n")) });
    quote = [];
  };
  const flushList = () => {
    if (list !== undefined) blocks.push({ type: "list", ...list });
    list = undefined;
  };
  const flushAll = () => {
    flushParagraph();
    flushQuote();
    flushList();
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const fence = FENCE.exec(line);
    if (fence !== null) {
      flushAll();
      const open = fence[1]!;
      const body: string[] = [];
      let closed = false;
      for (index++; index < lines.length; index++) {
        const next = lines[index]!;
        const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(next);
        if (close !== null && close[1]![0] === open[0] && close[1]!.length >= open.length) {
          closed = true;
          break;
        }
        body.push(next);
      }
      blocks.push({ type: "code", language: fence[2]!.toLowerCase(), code: body.join("\n"), closed });
      continue;
    }
    if (line.trim() === "") {
      flushAll();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading !== null) {
      flushAll();
      blocks.push({ type: "heading", level: heading[1]!.length, runs: parseInline(heading[2]!) });
      continue;
    }
    if (RULE.test(line)) {
      flushAll();
      blocks.push({ type: "rule" });
      continue;
    }
    const quoted = QUOTE.exec(line);
    if (quoted !== null) {
      flushParagraph();
      flushList();
      quote.push(quoted[1]!);
      continue;
    }
    const bullet = BULLET.exec(line);
    const ordered = bullet === null ? ORDERED.exec(line) : null;
    if (bullet !== null || ordered !== null) {
      flushParagraph();
      flushQuote();
      const isOrdered = ordered !== null;
      if (list !== undefined && list.ordered !== isOrdered) flushList();
      list ??= { ordered: isOrdered, items: [] };
      list.items.push({
        marker: isOrdered ? `${ordered[1]}.` : "•",
        runs: parseInline(isOrdered ? ordered[2]! : bullet![1]!),
      });
      continue;
    }
    // A line under a list item continues it.
    if (list !== undefined && /^\s{2,}\S/.test(line)) {
      const item = list.items[list.items.length - 1]!;
      item.runs = parseInline(`${plainText(item.runs)}\n${line.trim()}`);
      continue;
    }
    flushQuote();
    flushList();
    paragraph.push(line);
  }
  flushAll();
  return blocks;
}

/** The text a block shows, without its marks, as accessibility and copying read it. */
export function plainText(runs: readonly MarkdownRun[]): string {
  return runs.map((run) => run.text).join("");
}

/** A whole reply as plain text, for Copy and for screen readers. */
export function blocksText(blocks: readonly MarkdownBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case "code":
          return block.code;
        case "rule":
          return "";
        case "list":
          return block.items.map((item) => `${item.marker} ${plainText(item.runs)}`).join("\n");
        default:
          return plainText(block.runs);
      }
    })
    .filter((text) => text !== "")
    .join("\n\n");
}
