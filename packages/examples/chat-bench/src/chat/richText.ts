// A message's formatting, as messengers write it: *bold*, _italic_, ~strikethrough~, `code`, and
// links (http, https and www.). Parsed once when a row is prepared; the native side measures and
// draws the same runs (Modules/TextMetrics, RichTextStyle).

/** A stretch of text in one style. Mirrors the native module's RichRun. */
export interface RichRun {
  text: string;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  /** Where a tap goes; "" for plain text. */
  link: string;
}

type Style = Pick<RichRun, "bold" | "italic" | "strike">;

const MARKS: Record<string, keyof Style> = { "*": "bold", _: "italic", "~": "strike" };
const PLAIN: Style = { bold: false, italic: false, strike: false };
/** What may come before an opening mark and after a closing one. */
const BEFORE = /[\s([{"'“‘¿¡]/;
const AFTER = /[\s.,!?;:)\]}"'”’…]/;
const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
/** Punctuation that ends a sentence rather than a link. */
const LINK_TAIL = /[.,!?;:)\]}'"”’…]+$/;

const isSpace = (char: string | undefined) => char === undefined || /\s/.test(char);

function opensAt(text: string, index: number, mark: string) {
  const next = text[index + 1];
  return (index === 0 || BEFORE.test(text[index - 1]!)) && !isSpace(next) && next !== mark;
}

/** The index of the mark closing one opened at `index`, on the same line, or -1. */
function closing(text: string, index: number, mark: string) {
  for (let at = index + 2; at < text.length; at++) {
    const char = text[at]!;
    if (char === "\n") return -1;
    if (char !== mark || isSpace(text[at - 1])) continue;
    const after = text[at + 1];
    if (after === undefined || AFTER.test(after)) return at;
  }
  return -1;
}

/** Plain text, with its links as runs of their own. */
function pushPlain(text: string, style: Style, out: RichRun[]) {
  let last = 0;
  for (const match of text.matchAll(LINK)) {
    let url = match[0];
    const tail = LINK_TAIL.exec(url)?.[0] ?? "";
    url = url.slice(0, url.length - tail.length);
    if (url.length <= 4) continue;
    const start = match.index;
    if (start > last) out.push({ text: text.slice(last, start), ...style, code: false, link: "" });
    out.push({ text: url, ...style, code: false, link: /^www\./i.test(url) ? `https://${url}` : url });
    last = start + url.length;
  }
  if (last < text.length) out.push({ text: text.slice(last), ...style, code: false, link: "" });
}

function parseInto(text: string, style: Style, out: RichRun[]) {
  let plainStart = 0;
  let index = 0;
  while (index < text.length) {
    const char = text[index]!;
    const kind = MARKS[char];
    if ((char === "`" || kind !== undefined) && opensAt(text, index, char)) {
      const end = closing(text, index, char);
      if (end > 0) {
        pushPlain(text.slice(plainStart, index), style, out);
        const inner = text.slice(index + 1, end);
        if (char === "`") out.push({ text: inner, ...style, code: true, link: "" });
        else parseInto(inner, { ...style, [kind!]: true }, out);
        index = end + 1;
        plainStart = index;
        continue;
      }
    }
    index++;
  }
  pushPlain(text.slice(plainStart), style, out);
}

const sameStyle = (a: RichRun, b: RichRun) =>
  a.bold === b.bold && a.italic === b.italic && a.strike === b.strike && a.code === b.code && a.link === b.link;

/** A message's runs, neighbours of one style merged. */
export function parseRich(text: string): RichRun[] {
  const runs: RichRun[] = [];
  parseInto(text, PLAIN, runs);
  const merged: RichRun[] = [];
  for (const run of runs) {
    if (run.text === "") continue;
    const previous = merged.at(-1);
    if (previous !== undefined && sameStyle(previous, run)) previous.text += run.text;
    else merged.push({ ...run });
  }
  return merged;
}

/** Whether runs are one stretch of plain text, which a plain `<Text>` draws. */
export const isPlain = (runs: readonly RichRun[]) =>
  runs.length <= 1 &&
  (runs[0] === undefined ||
    (!runs[0].bold && !runs[0].italic && !runs[0].strike && !runs[0].code && runs[0].link === ""));

/** The text a reader sees, without the marks. */
export const shownText = (runs: readonly RichRun[]) => runs.map((run) => run.text).join("");

/** Plain text appended to runs, such as the room kept for a message's time. */
export const withPlainTail = (runs: readonly RichRun[], tail: string): RichRun[] => [
  ...runs,
  { text: tail, bold: false, italic: false, strike: false, code: false, link: "" },
];
