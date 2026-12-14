import type { MarkdownRun } from "./Markdown.nitro";
import { inline, literal } from "./inline";

export interface Block {
  offset: number;
  cells: MarkdownRun[][];
  heading: number;
}

function columns(line: string) {
  const text = line.trim();
  const values: string[] = [];
  let start = text.startsWith("|") ? 1 : 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === "\\") {
      i++;
      continue;
    }
    if (text[i] !== "|") continue;
    values.push(text.slice(start, i).trim());
    if (values.length > 24) return [];
    start = i + 1;
  }
  if (start < text.length) values.push(text.slice(start).trim());
  return values.length >= 2 && values.length <= 24 ? values : [];
}

function row(offset: number, values: string[], header = false): Block {
  return { offset, heading: 0, cells: values.map((value) => inline(value, header)) };
}

interface Context {
  fence?: string;
  header?: { offset: number; values: string[]; fallback: Block };
  width?: number;
}

function readLine(state: Context, offset: number, line: string, output: Block[]) {
  const block = (runs: MarkdownRun[], heading = 0): Block => ({ offset, cells: [runs], heading });
  if (state.fence) {
    const close = /^ {0,3}(`+|~+)\s*$/.exec(line);
    if (close?.[1]?.startsWith(state.fence)) delete state.fence;
    else output.push(block([literal(line || " ", true)]));
    return;
  }
  const values = line.includes("|") ? columns(line) : [];
  if (state.header) {
    const header = state.header;
    delete state.header;
    if (values.length === header.values.length && values.every((value) => /^:?-{3,}:?$/.test(value))) {
      output.push(row(header.offset, header.values, true));
      state.width = values.length;
      return;
    }
    output.push(header.fallback);
  }
  if (state.width && values.length === state.width) {
    output.push(row(offset, values));
    return;
  }
  delete state.width;
  const fence = /^ {0,3}(`{3,}|~{3,})/.exec(line);
  if (fence) {
    state.fence = fence[1]!;
    return;
  }
  if (!line.trim()) return;
  const heading = /^ {0,3}(#{1,6})\s+/.exec(line);
  const content = line
    .slice(heading?.[0].length ?? 0)
    .replace(/^ {0,3}>\s?/, "┃  ")
    .replace(/^(\s*)[-*+]\s+/, "$1•  ");
  const fallback = block(inline(content), heading?.[1]?.length);
  if (values.length) state.header = { offset, values, fallback };
  else output.push(fallback);
}

// Completed pages retain their identity across snapshots. Only copy the current
// page, and speculate on a copy of the fence/table state for the incomplete line.
export class MarkdownStream {
  private source = "";
  private start = 0;
  private state: Context = {};
  private pages: Block[][] = [];
  private current: Block[] = [];
  readonly stats = { scanned: 0, prefixBudget: 0, parsed: 0, resets: 0 };

  update(source: string, streaming: boolean): Block[][] {
    this.stats.prefixBudget += Math.min(this.source.length, source.length);
    if (!source.startsWith(this.source)) {
      this.source = "";
      this.start = 0;
      this.state = {};
      this.pages = [];
      this.current = [];
      this.stats.resets++;
    }
    let cursor = this.source.length;
    this.stats.scanned += source.length - cursor;
    this.source = source;
    while (cursor < source.length) {
      const end = source.indexOf("\n", cursor);
      if (end < 0) break;
      const line = source.slice(this.start, end).replace(/\r$/, "");
      this.stats.parsed += line.length;
      readLine(this.state, this.start, line, this.current);
      if (this.current.length >= 64) {
        this.pages.push(this.current);
        this.current = [];
      }
      cursor = this.start = end + 1;
    }
    const tail = this.current.slice();
    const state = { ...this.state };
    // A token boundary may bisect an emoji. Keep the unmatched lead surrogate off the bridge.
    const last = source.charCodeAt(source.length - 1);
    const pending = source.slice(this.start, streaming && last >= 0xd800 && last <= 0xdbff ? -1 : undefined);
    if (streaming && pending.length > 2048) {
      if (state.header) tail.push(state.header.fallback);
      tail.push({ offset: this.start, heading: 0, cells: [[literal(pending, !!state.fence)]] });
    } else {
      this.stats.parsed += pending.length;
      if (pending) readLine(state, this.start, pending.replace(/\r$/, ""), tail);
      if (state.header) tail.push(state.header.fallback);
    }
    return [...this.pages, tail];
  }
}
