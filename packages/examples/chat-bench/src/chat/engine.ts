import type { ListItem } from "nitro-ui-renderer";
import { clock, dayNumber, duration, withMetaRoom } from "./format";
import {
  PHOTO_WIDTH,
  photoHeight,
  photoRowHeight,
  textRowHeight,
  voiceRowHeight,
  DAY_HEIGHT,
  type ChatLayout,
} from "./metrics";

/** A message as stored in the conversation file. */
export type Message = {
  id: number;
  author: "me" | "them";
  timestamp: string;
  type: "text" | "photo" | "voice";
  text?: string;
  photo?: string;
  width?: number;
  height?: number;
  duration?: number;
};

export type DayRow = { readonly kind: "day"; readonly day: number };
export type MessageRow = {
  readonly kind: "text" | "photo" | "voice";
  readonly id: number;
  readonly me: boolean;
  readonly time: string;
  /** Starts a group of messages from one person: drawn with a tail and more space above. */
  readonly first: boolean;
  /** The text or caption, with room for the time at the end. */
  readonly text?: string;
  readonly photo?: string;
  readonly photoHeight?: number;
  /** The photo's layout, made once with the row. */
  readonly photoLayout?: { readonly width: number; readonly height: number };
  readonly duration?: number;
  /** "m:ss" of a voice note. */
  readonly durationLabel?: string;
};
export type ChatRows = { day: DayRow; text: MessageRow; photo: MessageRow; voice: MessageRow };
export type ChatItem = ListItem<ChatRows>;

/** How the list should take an update: append rows at the end, or replace the whole window. */
export type ChatChange =
  | { kind: "none" }
  | { kind: "append"; items: ChatItem[] }
  | { kind: "replace"; items: ChatItem[] };

export interface ChatEngineOptions {
  messages: readonly Message[];
  layout: ChatLayout;
  /** Heights, in points, of texts wrapped at `width`. One native call per batch. */
  measure: (texts: string[], width: number) => number[];
  /** Wall-clock seconds (see format.wallNow). */
  now: () => number;
  /** Rows shown at launch, rows per page, most rows kept in the list. */
  initial?: number;
  page?: number;
  max?: number;
}

const fileSeconds = (message: Message) => Date.parse(message.timestamp) / 1000;

/**
 * The conversation as list rows, prepared a page at a time and newest first.
 *
 * Rows are numbered relative to launch: row k < 0 comes from the file (row -1 is its last
 * message), row k >= 0 arrived since launch. Only rows the reader has come near are prepared.
 * The list holds a bounded window [lo, hi) of rows, so an arrival or a page costs O(window).
 */
export class ChatEngine {
  readonly initial: number;
  readonly page: number;
  readonly max: number;
  /** Whole days added to the file's dates so its last day is yesterday. */
  readonly shift: number;
  private readonly messages: readonly Message[];
  readonly layout: ChatLayout;
  private readonly measure: ChatEngineOptions["measure"];
  private readonly now: () => number;
  private readonly history: (DayRow | MessageRow)[] = [];
  private readonly historyHeights: number[] = [];
  private readonly live: (DayRow | MessageRow)[] = [];
  private readonly liveHeights: number[] = [];
  /** Messages [0, unprepared) of the file have no rows yet. */
  private unprepared: number;
  private lo: number;
  private hi: number;
  /** Top edge of each window row, from the window's top, and the window's total height. */
  private tops: number[] = [];
  private total = 0;
  private lastMessage = -1;
  private lastDay: number;
  private nextId: number;
  private replayed = 0;

  constructor(options: ChatEngineOptions) {
    this.messages = options.messages;
    this.layout = options.layout;
    this.measure = options.measure;
    this.now = options.now;
    this.initial = options.initial ?? 200;
    this.page = options.page ?? 300;
    this.max = options.max ?? 900;
    const last = this.messages.at(-1);
    if (last === undefined) throw new Error("The conversation is empty.");
    const lastFileDay = dayNumber(fileSeconds(last));
    this.shift = dayNumber(this.now()) - 1 - lastFileDay;
    this.lastDay = lastFileDay + this.shift;
    this.nextId = last.id + 1;
    this.unprepared = this.messages.length;
    this.prepareTo(-this.initial);
    this.lo = Math.max(this.firstRow, -this.initial);
    this.hi = this.endRow;
  }

  private get firstRow() {
    return -this.history.length;
  }
  private get endRow() {
    return this.live.length;
  }
  private row(k: number) {
    return (k < 0 ? this.history[-1 - k] : this.live[k])!;
  }
  private height(k: number) {
    return (k < 0 ? this.historyHeights[-1 - k] : this.liveHeights[k])!;
  }
  private setHeight(k: number, value: number) {
    if (k < 0) this.historyHeights[-1 - k] = value;
    else this.liveHeights[k] = value;
  }

  /** Rows in the list. */
  get size() {
    return this.hi - this.lo;
  }
  /** Rows prepared from the file so far (pages grow it; arrivals never do). */
  get preparedHistory() {
    return this.history.length;
  }
  /** The window's rows' total height, in points. */
  get contentHeight() {
    return this.total;
  }
  get atLiveEnd() {
    return this.hi === this.endRow;
  }
  get hasOlder() {
    return this.lo > this.firstRow || this.unprepared > 0;
  }
  /** The newest message row, for the bottom anchor. */
  get lastMessageItem(): { type: MessageRow["kind"]; key: string } {
    const row = this.row(this.lastMessage) as MessageRow;
    return { type: row.kind, key: `${row.id}` };
  }

  /** Prepares older file messages until row `k` exists or the file is exhausted. */
  private prepareTo(k: number) {
    const { messages } = this;
    while (this.firstRow > k && this.unprepared > 0) {
      const index = --this.unprepared;
      const message = messages[index]!;
      const previous = messages[index - 1];
      const day = dayNumber(fileSeconds(message));
      const startsDay = previous === undefined || dayNumber(fileSeconds(previous)) !== day;
      const row = this.messageRow(message, startsDay || previous.author !== message.author);
      this.history.push(row);
      this.historyHeights.push(this.fixedHeight(row));
      if (startsDay) {
        this.history.push({ kind: "day", day: day + this.shift });
        this.historyHeights.push(DAY_HEIGHT);
      }
    }
  }

  private messageRow(message: Message, first: boolean): MessageRow {
    const me = message.author === "me";
    const time = clock(fileSeconds(message));
    const text = message.text === undefined ? undefined : withMetaRoom(message.text, me);
    if (message.type === "photo") {
      const height = photoHeight(message.width ?? 1, message.height ?? 1);
      return {
        kind: "photo",
        id: message.id,
        me,
        time,
        first,
        text,
        photo: message.photo,
        photoHeight: height,
        photoLayout: { width: PHOTO_WIDTH, height },
      };
    }
    if (message.type === "voice") {
      const seconds = message.duration ?? 0;
      return { kind: "voice", id: message.id, me, time, first, duration: seconds, durationLabel: duration(seconds) };
    }
    return { kind: "text", id: message.id, me, time, first, text };
  }

  /** The height of a row without text, or NaN until its text is measured. */
  private fixedHeight(row: DayRow | MessageRow) {
    if (row.kind === "day") return DAY_HEIGHT;
    if (row.kind === "voice") return voiceRowHeight(row.first);
    if (row.kind === "photo" && row.text === undefined) return photoRowHeight(row.first, row.photoHeight!, undefined);
    return Number.NaN;
  }

  /** Measures the texts of rows [lo, hi) that have no height yet, one native call per width. */
  private measureRange(lo: number, hi: number) {
    const texts: number[] = [];
    const captions: number[] = [];
    for (let k = lo; k < hi; k++) {
      if (Number.isNaN(this.height(k))) (this.row(k).kind === "text" ? texts : captions).push(k);
    }
    const apply = (rows: number[], width: number) => {
      if (rows.length === 0) return;
      const heights = this.measure(
        rows.map((k) => (this.row(k) as MessageRow).text!),
        width,
      );
      rows.forEach((k, i) => {
        const row = this.row(k) as MessageRow;
        const text = heights[i]!;
        this.setHeight(
          k,
          row.kind === "text" ? textRowHeight(row.first, text) : photoRowHeight(row.first, row.photoHeight!, text),
        );
      });
    };
    apply(texts, this.layout.textWidth);
    apply(captions, this.layout.captionWidth);
  }

  private item(k: number): ChatItem {
    const row = this.row(k);
    const height = this.height(k);
    if (row.kind === "day") return { type: "day", key: `d${row.day}`, data: row, height };
    return { type: row.kind, key: `${row.id}`, data: row, height };
  }

  /** The window's rows, measured, as list items. */
  items(): ChatItem[] {
    this.measureRange(this.lo, this.hi);
    const items: ChatItem[] = [];
    this.tops = [];
    let top = 0;
    for (let k = this.lo; k < this.hi; k++) {
      const item = this.item(k);
      items.push(item);
      this.tops.push(top);
      top += item.height!;
    }
    this.total = top;
    return items;
  }

  /** Brings the next older page into the window, dropping rows far below. */
  pageOlder(): ChatChange {
    if (!this.hasOlder) return { kind: "none" };
    this.prepareTo(this.lo - this.page);
    this.lo = Math.max(this.firstRow, this.lo - this.page);
    this.hi = Math.min(this.hi, this.lo + this.max);
    return { kind: "replace", items: this.items() };
  }

  /** Brings the next newer page into the window, dropping rows far above. */
  pageNewer(): ChatChange {
    if (this.atLiveEnd) return { kind: "none" };
    this.hi = Math.min(this.endRow, this.hi + this.page);
    this.lo = Math.max(this.lo, this.hi - this.max);
    return { kind: "replace", items: this.items() };
  }

  /**
   * Which edge the row at window `index` is near: the next page is asked for while the reader is
   * still `screens` viewports away from the end of what is loaded.
   */
  edgeNear(index: number, viewport: number, screens = 6): "older" | "newer" | undefined {
    const top = this.tops[index];
    if (top === undefined) return undefined;
    const reach = screens * viewport;
    if (top < reach && this.hasOlder) return "older";
    if (this.total - top < reach && !this.atLiveEnd) return "newer";
    return undefined;
  }

  /**
   * Adds a message dated now. `follow` says the reader is at the bottom (or sent it), so the list
   * shows it; otherwise a reader up in the history is left alone and a later page brings it.
   */
  add(me: boolean, text: string, follow: boolean): ChatChange {
    const wasAtEnd = this.atLiveEnd;
    const start = this.endRow;
    const now = this.now();
    const day = dayNumber(now);
    const startsDay = day !== this.lastDay;
    if (startsDay) {
      this.live.push({ kind: "day", day });
      this.liveHeights.push(DAY_HEIGHT);
    }
    const previous = this.row(this.lastMessage) as MessageRow;
    const row: MessageRow = {
      kind: "text",
      id: this.nextId++,
      me,
      time: clock(now),
      first: startsDay || previous.me !== me,
      text: withMetaRoom(text, me),
    };
    this.live.push(row);
    this.liveHeights.push(Number.NaN);
    this.measureRange(this.endRow - 1, this.endRow);
    this.lastDay = day;
    this.lastMessage = this.endRow - 1;

    if (wasAtEnd && (follow || this.size < this.max + this.page)) {
      const items: ChatItem[] = [];
      for (let k = start; k < this.endRow; k++) {
        const item = this.item(k);
        items.push(item);
        this.tops.push(this.total);
        this.total += item.height!;
      }
      this.hi = this.endRow;
      // Following at the bottom: drop rows far above so the window stays bounded.
      if (follow && this.size >= this.max + this.page) {
        this.lo = this.hi - this.max;
        return { kind: "replace", items: this.items() };
      }
      return { kind: "append", items };
    }
    if (me) {
      // Sending while reading far up: jump to the newest rows.
      this.hi = this.endRow;
      this.lo = Math.max(this.firstRow, this.hi - this.initial);
      return { kind: "replace", items: this.items() };
    }
    return { kind: "none" };
  }

  /** The k-th incoming message carries the k-th text written by "them" in the file, cycling. */
  nextIncomingText(): string {
    const { messages } = this;
    for (let scanned = 0; scanned < messages.length; scanned++) {
      const message = messages[this.replayed]!;
      this.replayed = (this.replayed + 1) % messages.length;
      if (message.author === "them" && message.type === "text") return message.text!;
    }
    throw new Error("The conversation has no text from them to replay.");
  }
}
