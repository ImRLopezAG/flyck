import type { ListItem } from "nitro-ui-renderer";
import type { SendStatus } from "../../../../../lib/persist";
import { clock, dayNumber, duration, metaRoom, withMetaRoom } from "./format";
import { isPlain, parseRich, shownText, withPlainTail, type RichRun } from "./rich-text";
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
  /** The text or caption as the reader sees it, with room for the time at the end. */
  readonly text?: string;
  /** A formatted text or caption: its runs, with room for the time at the end. Drawn by RichText. */
  readonly rich?: RichRun[];
  /** The formatted text's measured size, set when it is measured. */
  richWidth?: number;
  richHeight?: number;
  /** The reader's own message has been read: its ticks are coloured. */
  readonly read: boolean;
  /** A message the reader sent since launch, or restored from the database. */
  readonly status?: SendStatus;
  /** A bundled photo's file name (the generated conversation). */
  readonly photo?: string;
  /** A photo or video the user sent: its file path on the device. */
  readonly mediaPath?: string;
  /** The sent media is a video, drawn as its first frame's placeholder with a play mark. */
  readonly video?: boolean;
  /** How much of a sent photo or video has uploaded, from 0 to 1, while it uploads. */
  readonly progress?: number;
  readonly photoHeight?: number;
  /** The photo's layout, made once with the row. */
  readonly photoLayout?: { readonly width: number; readonly height: number };
  readonly duration?: number;
  /** "m:ss" of a voice note. */
  readonly durationLabel?: string;
  /** A recorded voice note's levels, from 0 to 1; its file is `mediaPath`. */
  readonly waveform?: readonly number[];
};
export type ChatRows = { day: DayRow; text: MessageRow; photo: MessageRow; voice: MessageRow };
export type ChatItem = ListItem<ChatRows>;

/** How the list should take an update: append rows at the end, or replace the whole window. */
export type ChatChange =
  | { kind: "none" }
  | { kind: "append"; items: ChatItem[] }
  | { kind: "replace"; items: ChatItem[] }
  /** One row changed in place, such as a message's ticks. Its height is unchanged. */
  | { kind: "update"; index: number; item: ChatItem };

/** How a message is added: its send status and when it was written, in wall-clock seconds. */
export interface AddOptions {
  status?: SendStatus;
  at?: number;
  /** A photo or video the user sends, in place of text. */
  media?: { path: string; width: number; height: number; video: boolean };
  /** How much of the media has uploaded, from 0 to 1. */
  progress?: number;
  /** A voice message the user recorded, in place of text. */
  voice?: { path: string; durationMs: number; waveform: readonly number[] };
}

export type RestoredMessage = { text: string; options: AddOptions };

export interface ChatEngineOptions {
  messages: readonly Message[];
  layout: ChatLayout;
  /** Heights, in points, of texts wrapped at `width`. One native call per batch. */
  measure: (texts: string[], width: number) => number[];
  /**
   * Sizes, in points, of formatted texts wrapped at `width`, as RichText draws them. Without it,
   * a formatted text is measured as its plain text.
   */
  measureRich?: (texts: RichRun[][], width: number) => { width: number; height: number }[];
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
  private readonly measureRich: ChatEngineOptions["measureRich"];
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
  /** The id of the row the last `add` made. */
  lastAddedId = -1;

  constructor(options: ChatEngineOptions) {
    this.messages = options.messages;
    this.layout = options.layout;
    this.measure = options.measure;
    this.measureRich = options.measureRich;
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

  /** A text as a row shows it: plain, or formatted with its runs. */
  private body(source: string | undefined, me: boolean): Pick<MessageRow, "text" | "rich"> {
    if (source === undefined) return {};
    const runs = parseRich(source);
    if (isPlain(runs)) return { text: withMetaRoom(source, me) };
    return { text: withMetaRoom(shownText(runs), me), rich: withPlainTail(runs, metaRoom(me)) };
  }

  private messageRow(message: Message, first: boolean): MessageRow {
    const me = message.author === "me";
    const time = clock(fileSeconds(message));
    const { text, rich } = this.body(message.text, me);
    // Everything in the file has been read; only what the reader sends now waits for it.
    const read = me;
    if (message.type === "photo") {
      const height = photoHeight(message.width ?? 1, message.height ?? 1);
      return {
        kind: "photo",
        id: message.id,
        me,
        time,
        first,
        text,
        rich,
        read,
        photo: message.photo,
        photoHeight: height,
        photoLayout: { width: PHOTO_WIDTH, height },
      };
    }
    if (message.type === "voice") {
      const seconds = message.duration ?? 0;
      return {
        kind: "voice",
        id: message.id,
        me,
        time,
        first,
        read,
        duration: seconds,
        durationLabel: duration(seconds),
      };
    }
    return { kind: "text", id: message.id, me, time, first, text, rich, read };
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
    const setText = (k: number, text: number) => {
      const row = this.row(k) as MessageRow;
      this.setHeight(
        k,
        row.kind === "text" ? textRowHeight(row.first, text) : photoRowHeight(row.first, row.photoHeight!, text),
      );
    };
    const apply = (rows: number[], width: number) => {
      const isRich = (k: number) => this.measureRich !== undefined && (this.row(k) as MessageRow).rich !== undefined;
      const plain = rows.filter((k) => !isRich(k));
      const rich = rows.filter(isRich);
      if (plain.length > 0) {
        const heights = this.measure(
          plain.map((k) => (this.row(k) as MessageRow).text!),
          width,
        );
        plain.forEach((k, i) => setText(k, heights[i]!));
      }
      if (rich.length > 0) {
        const sizes = this.measureRich!(
          rich.map((k) => (this.row(k) as MessageRow).rich!),
          width,
        );
        rich.forEach((k, i) => {
          const row = this.row(k) as MessageRow;
          row.richWidth = sizes[i]!.width;
          row.richHeight = sizes[i]!.height;
          setText(k, sizes[i]!.height);
        });
      }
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

  /** Restores saved messages together. Only the final window needs measurement, when items() runs. */
  restoreSent(messages: ReadonlyMap<string, RestoredMessage>): Map<string, number> {
    const ids = new Map<string, number>();
    for (const [id, { text, options }] of messages) {
      const wasAtEnd = this.atLiveEnd;
      this.appendLive(true, text, options);
      ids.set(id, this.lastAddedId);
      this.hi = this.endRow;
      // Match a series of outgoing messages, including the jump back from older history.
      if (!wasAtEnd) this.lo = Math.max(this.firstRow, this.hi - this.initial);
      else if (this.size >= this.max + this.page) this.lo = this.hi - this.max;
    }
    return ids;
  }

  private appendLive(me: boolean, text: string, options: AddOptions) {
    const now = options.at ?? this.now();
    const day = dayNumber(now);
    // Separators only move forward. The history owns every day up to its last (yesterday); a
    // stored message restored from a day already shown, or from before an arrival that came first,
    // stays under the newest separator rather than repeating a day's key.
    const startsDay = day > this.lastDay;
    if (startsDay) {
      this.live.push({ kind: "day", day });
      this.liveHeights.push(DAY_HEIGHT);
    }
    const previous = this.row(this.lastMessage) as MessageRow;
    const first = startsDay || previous.me !== me;
    const common = {
      id: this.nextId++,
      me,
      time: clock(now),
      first,
      read: options.status === "read",
      ...(options.status === undefined ? {} : { status: options.status }),
      ...(options.progress === undefined ? {} : { progress: options.progress }),
    };
    const media = options.media;
    const voice = options.voice;
    let row: MessageRow;
    if (voice !== undefined) {
      const seconds = Math.round(voice.durationMs / 1000);
      row = {
        kind: "voice",
        ...common,
        mediaPath: voice.path,
        duration: seconds,
        durationLabel: duration(seconds),
        waveform: voice.waveform,
      };
    } else if (media === undefined) {
      row = { kind: "text", ...common, ...this.body(text, me) };
    } else {
      // Unknown dimensions show as a 4:3 landscape.
      const height = media.width > 0 && media.height > 0 ? photoHeight(media.width, media.height) : photoHeight(4, 3);
      row = {
        kind: "photo",
        ...common,
        mediaPath: media.path,
        video: media.video,
        photoHeight: height,
        photoLayout: { width: PHOTO_WIDTH, height },
        ...(text === "" ? {} : this.body(text, me)),
      };
    }
    this.lastAddedId = row.id;
    this.live.push(row);
    this.liveHeights.push(
      voice !== undefined
        ? voiceRowHeight(first)
        : media !== undefined && text === ""
          ? photoRowHeight(first, row.photoHeight!, undefined)
          : Number.NaN,
    );
    if (startsDay) this.lastDay = day;
    this.lastMessage = this.endRow - 1;
  }

  /**
   * Adds a message dated now. `follow` says the reader is at the bottom (or sent it), so the list
   * shows it; otherwise a reader up in the history is left alone and a later page brings it.
   */
  add(me: boolean, text: string, follow: boolean, options: AddOptions = {}): ChatChange {
    const wasAtEnd = this.atLiveEnd;
    const start = this.endRow;
    this.appendLive(me, text, options);
    this.measureRange(this.endRow - 1, this.endRow);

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

  /**
   * Changes a message's send status, such as pending to sent. Only messages added since launch
   * have one. Returns the row to update when it is in the list.
   */
  setStatus(id: number, status: SendStatus): ChatChange {
    return this.change(id, (row) => (row.status === status ? undefined : { ...row, status, read: status === "read" }));
  }

  /** Shows how much of a sent photo or video has uploaded; `undefined` when it is done. */
  setProgress(id: number, progress: number | undefined): ChatChange {
    return this.change(id, (row) => {
      if (row.progress === progress) return undefined;
      const { progress: _, ...rest } = row;
      return progress === undefined ? rest : { ...rest, progress };
    });
  }

  /** Replaces a message the user sent since launch; its height stays. */
  private change(id: number, next: (row: MessageRow) => MessageRow | undefined): ChatChange {
    for (let k = this.endRow - 1; k >= 0; k--) {
      const row = this.live[k]!;
      if (row.kind === "day" || row.id !== id) continue;
      const replaced = next(row);
      if (replaced === undefined) return { kind: "none" };
      this.live[k] = replaced;
      if (k < this.lo || k >= this.hi) return { kind: "none" };
      return { kind: "update", index: k - this.lo, item: this.item(k) };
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
