import { describe, expect, it } from "bun:test";
import {
  changeCount,
  isBlank,
  lastSynced,
  longDate,
  noteTitle,
  preview,
  remoteWins,
  rowDate,
  rowSubtitle,
  syncLine,
  visibleNotes,
} from "../src/logic";
import type { Note } from "../src/schema";

const at = (y: number, m: number, d: number, h = 9, min = 41) => new Date(y, m - 1, d, h, min).getTime();
const NOW = at(2026, 12, 6, 14, 5);
const note = (over: Partial<Note>): Note => ({
  id: "n",
  title: "",
  body: "",
  createdAt: 0,
  updatedAt: 0,
  deletedAt: null,
  dirty: 0,
  ...over,
});

describe("dates", () => {
  it("shows the time today, Yesterday, a weekday within a week, then a short date", () => {
    expect(rowDate(at(2026, 12, 6), NOW, "en-US")).toBe("9:41 AM");
    expect(rowDate(at(2026, 12, 5, 23, 59), NOW, "en-US")).toBe("Yesterday");
    expect(rowDate(at(2026, 12, 3), NOW, "en-US")).toBe("Thursday");
    expect(rowDate(at(2026, 11, 20), NOW, "en-US")).toBe("11/20/26");
    expect(rowDate(at(2026, 12, 6, 0, 5), NOW, "en-US")).toBe("12:05 AM");
    expect(rowDate(at(2026, 12, 6, 12, 0), NOW, "en-US")).toBe("12:00 PM");
    // A 24-hour, day-first locale gets its own convention.
    expect(rowDate(at(2026, 12, 6, 15, 7), NOW, "de-DE")).toBe("15:07");
    expect(rowDate(at(2026, 11, 20), NOW, "en-GB")).toBe("20/11/2026");
  });
  it("writes the long date like Notes", () => {
    expect(longDate(at(2026, 12, 6), "en-US")).toBe("December 6, 2026 at 9:41 AM");
  });
  it("says when the last sync was", () => {
    expect(lastSynced(undefined, NOW)).toBe("Never");
    expect(lastSynced(NOW - 5_000, NOW)).toBe("Just now");
    expect(lastSynced(NOW - 5 * 60_000, NOW)).toBe("5 min ago");
    expect(lastSynced(NOW - 3 * 3_600_000, NOW)).toBe("3 hr ago");
  });
});

describe("rows", () => {
  it("titles an untitled note after its first line, or New Note when it is empty", () => {
    expect(noteTitle(note({ title: "Groceries" }))).toBe("Groceries");
    expect(noteTitle(note({ body: "\n  Milk\neggs" }))).toBe("Milk");
    expect(noteTitle(note({}))).toBe("New Note");
  });
  it("previews the first line that is not the title, on one line", () => {
    expect(preview(note({ title: "T", body: "\nfirst   line\nsecond" }))).toBe("first line");
    expect(preview(note({ body: "Milk\neggs" }))).toBe("eggs");
    expect(preview(note({ title: "T" }))).toBe("");
    expect(rowSubtitle(note({ title: "T", body: "hello", updatedAt: at(2026, 12, 6) }), NOW, "en-US")).toBe(
      "9:41 AM  hello",
    );
    expect(rowSubtitle(note({ title: "T", updatedAt: at(2026, 12, 6) }), NOW, "en-US")).toBe(
      "9:41 AM  No additional text",
    );
  });
  it("hides deleted notes, filters by title and body, and sorts newest edit first", () => {
    const all = [
      note({ id: "a", title: "Milk", updatedAt: 1 }),
      note({ id: "b", title: "Plans", body: "buy MILK", updatedAt: 3 }),
      note({ id: "c", title: "Gone", updatedAt: 9, deletedAt: 10 }),
    ];
    expect(visibleNotes(all).map((n) => n.id)).toEqual(["b", "a"]);
    expect(visibleNotes(all, " milk ").map((n) => n.id)).toEqual(["b", "a"]);
    expect(visibleNotes(all, "plans").map((n) => n.id)).toEqual(["b"]);
    expect(visibleNotes(all, "zzz")).toEqual([]);
  });
  it("knows a blank note", () => {
    expect(isBlank(note({ title: " ", body: "\n" }))).toBe(true);
    expect(isBlank(note({ body: "x" }))).toBe(false);
  });
});

describe("sync", () => {
  it("lets the newer edit win and keeps the local row on a tie", () => {
    expect(remoteWins(undefined, { updatedAt: 1 })).toBe(true);
    expect(remoteWins({ updatedAt: 5 }, { updatedAt: 6 })).toBe(true);
    expect(remoteWins({ updatedAt: 5 }, { updatedAt: 5 })).toBe(false);
    expect(remoteWins({ updatedAt: 6 }, { updatedAt: 5 })).toBe(false);
  });
  const base = { enabled: true, online: true, pending: 0, failed: 0, pushing: false, pulling: false };
  it("shows nothing when sync is off or all is synced", () => {
    expect(syncLine({ ...base, enabled: false, pending: 4, failed: 1 }).kind).toBe("hidden");
    expect(syncLine(base).kind).toBe("hidden");
  });
  it("describes waiting, syncing and failed changes in plain words", () => {
    expect(syncLine({ ...base, online: false, pending: 3 })).toEqual({
      kind: "waiting",
      text: "3 changes waiting for a connection",
    });
    expect(syncLine({ ...base, pending: 1 })).toEqual({ kind: "waiting", text: "1 change waiting to sync" });
    expect(syncLine({ ...base, pending: 1, pushing: true }).kind).toBe("syncing");
    expect(syncLine({ ...base, pending: 1, failed: 1 })).toEqual({
      kind: "failed",
      text: "Couldn't sync 1 change. Tap to retry.",
    });
  });
});

it("counts changes in the singular and the plural", () => {
  expect(changeCount(1)).toBe("1 change");
  expect(changeCount(2)).toBe("2 changes");
});
