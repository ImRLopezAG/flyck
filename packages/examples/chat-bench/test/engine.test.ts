/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { ACTIONS, generateMessages, MESSAGE_COUNT, OPENERS } from "../scripts/generate-messages";
import {
  ChatEngine,
  type Message,
  type MessageRow,
  type RestoredMessage,
} from "../src/app/_tabs/chats/modules/helpers/engine";
import {
  clock,
  dayLabel,
  dayNumber,
  duration,
  wallNow,
  withMetaRoom,
} from "../src/app/_tabs/chats/modules/helpers/format";
import {
  chatLayout,
  photoHeight,
  photoRowHeight,
  textRowHeight,
  voiceRowHeight,
} from "../src/app/_tabs/chats/modules/helpers/metrics";

const messages = generateMessages() as Message[];
// 2025-09-10 12:00 on the wall clock: the file ends 2025-08-31, so its days move by 9.
const NOW = Date.UTC(2025, 8, 10, 12, 0, 0) / 1000;

function engine(options: { measured?: string[][] } = {}) {
  const measured = options.measured ?? [];
  return new ChatEngine({
    messages,
    layout: chatLayout(390),
    measure: (texts) => {
      measured.push(texts);
      return texts.map((text) => 22 * (1 + (text.match(/\n/g)?.length ?? 0)));
    },
    now: () => NOW,
  });
}

describe("generated conversation", () => {
  it("is deterministic, 10,000 messages, with the benchmark's mix", () => {
    expect(generateMessages()).toEqual(messages);
    expect(messages).toHaveLength(MESSAGE_COUNT);
    const share = (type: Message["type"]) => messages.filter((message) => message.type === type).length / MESSAGE_COUNT;
    expect(share("text")).toBeCloseTo(0.79, 1);
    expect(share("photo")).toBeCloseTo(0.12, 1);
    expect(share("voice")).toBeCloseTo(0.09, 1);
    expect(messages.every((message, i) => i === 0 || message.timestamp > messages[i - 1]!.timestamp)).toBe(true);
    // Nobody writes between midnight and 7am.
    expect(messages.every((message) => Number(message.timestamp.slice(11, 13)) >= 7)).toBe(true);
  });
});

describe("generated grammar", () => {
  it("follows every opener with the verb form it needs", () => {
    const forms = { base: 0, past: 1, third: 2 } as const;
    let checked = 0;
    for (const message of messages) {
      for (const opener of OPENERS) {
        let at = message.text?.indexOf(`${opener.text} `) ?? -1;
        while (at >= 0) {
          const rest = message.text!.slice(at + opener.text.length + 1);
          const action = ACTIONS.find((phrase) => phrase.some((form) => rest.startsWith(form)));
          expect(action).toBeDefined();
          expect(rest.startsWith(action![forms[opener.form]])).toBe(true);
          checked++;
          at = message.text!.indexOf(`${opener.text} `, at + 1);
        }
      }
    }
    expect(checked).toBeGreaterThan(3000);
  });
});

describe("format", () => {
  it("reads times on the wall clock and labels days relative to today", () => {
    expect(clock(Date.parse("2025-03-03T08:05:00Z") / 1000)).toBe("08:05");
    expect(duration(75)).toBe("1:15");
    const today = dayNumber(NOW);
    expect(dayLabel(today, today)).toBe("Today");
    expect(dayLabel(today - 1, today)).toBe("Yesterday");
    expect(dayLabel(dayNumber(Date.parse("2025-03-03T10:00:00Z") / 1000), today)).toBe("Mon 3 Mar");
    expect(dayLabel(dayNumber(Date.parse("2024-12-30T10:00:00Z") / 1000), today)).toBe("Mon 30 Dec 2024");
    expect(wallNow(60_000, -120)).toBe(60 + 7200);
    expect(withMetaRoom("hi", true).length).toBeGreaterThan(withMetaRoom("hi", false).length);
  });
});

describe("ChatEngine", () => {
  it("prepares and measures only the newest window at launch", () => {
    const measured: string[][] = [];
    const chat = engine({ measured });
    const items = chat.items();
    expect(items.length).toBe(chat.size);
    expect(chat.size).toBeLessThanOrEqual(200 + 10);
    expect(chat.preparedHistory).toBeLessThan(260);
    // One native call per wrapping width, for the window only.
    expect(measured.length).toBeLessThanOrEqual(2);
    expect(measured.flat().length).toBeLessThan(220);
    expect(items.every((item) => Number.isFinite(item.height))).toBe(true);
    expect(items.at(-1)!.key).toBe(`${MESSAGE_COUNT}`);
  });

  it("moves the file's days so its last day is yesterday, one separator per day", () => {
    const chat = engine();
    const days = chat.items().filter((item) => item.type === "day");
    const last = days.at(-1)!.data as { day: number };
    expect(last.day).toBe(dayNumber(NOW) - 1);
    expect(new Set(days.map((item) => item.key)).size).toBe(days.length);
  });

  it("gives each row its exact height from the measured text", () => {
    const chat = engine();
    for (const item of chat.items()) {
      if (item.type === "text") {
        const row = item.data as MessageRow;
        const lines = 1 + (row.text!.match(/\n/g)?.length ?? 0);
        expect(item.height).toBe(textRowHeight(row.first, 22 * lines));
      }
      if (item.type === "voice") expect(item.height).toBe(voiceRowHeight((item.data as MessageRow).first));
    }
  });

  it("loads older pages until message 1, keeping the window bounded", () => {
    const chat = engine();
    chat.items();
    let pages = 0;
    while (chat.hasOlder) {
      expect(chat.pageOlder().kind).toBe("replace");
      expect(chat.size).toBeLessThanOrEqual(900);
      pages++;
    }
    expect(pages).toBeGreaterThan(30);
    expect(chat.items()[1]!.key).toBe("1");
    expect(chat.pageOlder().kind).toBe("none");
    // And back down to the newest rows.
    while (!chat.atLiveEnd) chat.pageNewer();
    expect(chat.items().at(-1)!.key).toBe(`${MESSAGE_COUNT}`);
  });

  it("asks for a page while the reader is still 5 or more screens from the loaded edge", () => {
    const chat = engine();
    const items = chat.items();
    const viewport = 700;
    expect(chat.edgeNear(0, viewport)).toBe("older");
    expect(chat.edgeNear(items.length - 1, viewport)).toBeUndefined();
    // The first row that does not ask is at least five screens below the top.
    let index = 0;
    while (chat.edgeNear(index, viewport) === "older") index++;
    const top = items.slice(0, index).reduce((sum, item) => sum + item.height!, 0);
    expect(top).toBeGreaterThanOrEqual(5 * viewport);
  });

  it("restores a backlog with one measurement per width and retains earlier pages and status ids", () => {
    const measured: string[][] = [];
    const chat = engine({ measured });
    const control = engine();
    chat.items();
    control.items();
    measured.length = 0;
    const backlog = new Map<string, RestoredMessage>();
    for (let i = 0; i < 1500; i++) {
      backlog.set(String(i), {
        text: `stored ${i}`,
        options: { at: NOW + i * 90, status: "sent" },
      });
    }
    backlog.set("photo", {
      text: "caption",
      options: { at: NOW + 1500 * 90, media: { path: "/test", width: 30, height: 40, video: false } },
    });
    backlog.set("voice", {
      text: "",
      options: { at: NOW + 1501 * 90, voice: { path: "/note", durationMs: 1234, waveform: [1] } },
    });
    const ids = chat.restoreSent(backlog);
    for (const [key, { text, options }] of backlog) {
      control.add(true, text, true, options);
      expect(ids.get(key)).toBe(control.lastAddedId);
    }
    expect(chat.items()).toEqual(control.items());
    expect(chat.contentHeight).toBe(control.contentHeight);
    expect(measured).toHaveLength(2);
    expect(measured.flat().length).toBeLessThan(chat.size);
    expect(chat.setStatus(ids.get("1499")!, "read")).toEqual(control.setStatus(ids.get("1499")!, "read"));
    // Rows outside the restored window must still acquire the right height when paged in.
    expect(chat.pageOlder()).toEqual(control.pageOlder());
    expect(chat.pageOlder()).toEqual(control.pageOlder());
    expect(chat.pageOlder()).toEqual(control.pageOlder());
    const late = new Map([["late", { text: "late", options: { at: NOW + 1502 * 90 } }]]);
    chat.restoreSent(late);
    control.add(true, "late", true, late.get("late")!.options);
    expect(chat.items()).toEqual(control.items());
  });

  it("appends arrivals at the bottom without touching the history", () => {
    const chat = engine();
    chat.items();
    const prepared = chat.preparedHistory;
    const change = chat.add(false, chat.nextIncomingText(), true);
    expect(change.kind).toBe("append");
    if (change.kind !== "append") return;
    // Today's separator, then the message, dated now.
    expect(change.items.map((item) => item.type)).toEqual(["day", "text"]);
    expect((change.items[1]!.data as MessageRow).time).toBe("12:00");
    expect(chat.add(false, "again", true).kind).toBe("append");
    expect(chat.preparedHistory).toBe(prepared);
  });

  it("replays the file's texts from them, in order, as incoming messages", () => {
    const chat = engine();
    const theirs = messages.filter((message) => message.author === "them" && message.type === "text");
    expect([chat.nextIncomingText(), chat.nextIncomingText(), chat.nextIncomingText()]).toEqual(
      theirs.slice(0, 3).map((message) => message.text!),
    );
  });

  it("leaves a reader in the history alone, and jumps to the end when they send", () => {
    const chat = engine();
    chat.items();
    chat.pageOlder();
    chat.pageOlder();
    chat.pageOlder();
    chat.pageOlder();
    expect(chat.atLiveEnd).toBe(false);
    expect(chat.add(false, "hello", false).kind).toBe("none");
    const sent = chat.add(true, "on my way", true);
    expect(sent.kind).toBe("replace");
    expect(chat.atLiveEnd).toBe(true);
    expect(chat.lastMessageItem.key).toBe(`${MESSAGE_COUNT + 2}`);
  });

  it("drops old rows above while following a long stream of arrivals", () => {
    const chat = engine();
    chat.items();
    let replaced = 0;
    for (let i = 0; i < 1400; i++) if (chat.add(false, "ping", true).kind === "replace") replaced++;
    expect(replaced).toBeGreaterThan(0);
    expect(chat.size).toBeLessThan(900 + 300);
  });
});

describe("send status", () => {
  it("adds a sent message as pending and updates its row in place", () => {
    const chat = engine();
    const before = chat.items().length;
    const added = chat.add(true, "On my way", true, { status: "pending" });
    expect(added.kind).toBe("append");
    const id = chat.lastAddedId;
    const update = chat.setStatus(id, "sent");
    expect(update.kind).toBe("update");
    if (update.kind !== "update") return;
    expect(update.item.key).toBe(String(id));
    expect(update.item.data).toMatchObject({ status: "sent", read: false });
    expect(update.index).toBe(chat.size - 1);
    const read = chat.setStatus(id, "read");
    expect(read.kind === "update" && read.item.data).toMatchObject({ status: "read", read: true });
    expect(chat.setStatus(id, "read").kind).toBe("none");
    expect(chat.items().length).toBeGreaterThan(before);
  });

  it("restores a stored message at its own time", () => {
    const chat = engine();
    chat.add(true, "Earlier", true, { status: "failed", at: NOW - 60 });
    const row = chat.items().at(-1)!.data as { status?: string; time: string };
    expect(row.status).toBe("failed");
    expect(row.time).toBe(clock(NOW - 60));
  });
});

describe("day separators", () => {
  const DAY = 86_400;
  const keys = (chat: ChatEngine) => {
    const all = chat.items().map((item) => `${item.type}:${item.key}`);
    return { all, days: all.filter((key) => key.startsWith("day:")) };
  };

  it("never repeats a day the history already shows when stored messages restore after an arrival", () => {
    const chat = engine();
    chat.items();
    // A message arrives today before the stored messages have loaded.
    chat.add(false, "hi", true);
    // Then the stored messages restore: sent three days ago and yesterday, both days in the history,
    // and one earlier today.
    chat.add(true, "three days ago", true, { status: "read", at: NOW - 3 * DAY });
    chat.add(true, "yesterday", true, { status: "read", at: NOW - DAY });
    chat.add(true, "this morning", true, { status: "read", at: NOW - 3600 });
    const { all, days } = keys(chat);
    expect(new Set(all).size).toBe(all.length);
    expect(days.filter((key) => key === `day:d${dayNumber(NOW)}`)).toHaveLength(1);
  });

  it("adds one separator at the boundary between the history and today's messages", () => {
    const chat = engine();
    chat.items();
    // Stored from yesterday, the history's last day: no new separator.
    expect(chat.add(true, "late last night", true, { status: "read", at: NOW - DAY }).kind).toBe("append");
    const change = chat.add(false, "morning", true);
    expect(change.kind === "append" && change.items.map((item) => item.type)).toEqual(["day", "text"]);
    chat.add(true, "you up?", true);
    const { all, days } = keys(chat);
    expect(new Set(all).size).toBe(all.length);
    expect(days.slice(-2)).toEqual([`day:d${dayNumber(NOW) - 1}`, `day:d${dayNumber(NOW)}`]);
  });
});

describe("sent media", () => {
  it("adds a photo the user picked at its exact height, and shows its upload progress in place", () => {
    const chat = engine();
    chat.add(true, "", true, {
      status: "pending",
      media: { path: "/tmp/a.jpg", width: 4000, height: 3000, video: false },
      progress: 0,
    });
    const id = chat.lastAddedId;
    const item = chat.items().at(-1)!;
    expect(item.type).toBe("photo");
    expect(item.data).toMatchObject({ mediaPath: "/tmp/a.jpg", video: false, progress: 0, status: "pending" });
    expect(item.height).toBe(
      photoRowHeight((item.data as { first: boolean }).first, photoHeight(4000, 3000), undefined),
    );
    const half = chat.setProgress(id, 0.5);
    expect(half.kind === "update" && half.item.data).toMatchObject({ progress: 0.5 });
    const done = chat.setProgress(id, undefined);
    expect(done.kind === "update" && done.item.data).not.toHaveProperty("progress");
    expect(done.kind === "update" && done.item.height).toBe(item.height);
  });

  it("draws unknown dimensions as a 4:3 landscape", () => {
    const chat = engine();
    chat.add(true, "", true, { media: { path: "/tmp/v.mp4", width: 0, height: 0, video: true } });
    expect(chat.items().at(-1)!.data).toMatchObject({ video: true, photoHeight: photoHeight(4, 3) });
  });
});
