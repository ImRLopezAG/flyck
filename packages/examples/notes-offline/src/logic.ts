import type { Note } from "./schema";
import type { WireNote } from "./protocol";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const startOfDay = (time: number) => {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

/**
 * Formats with the device's locale, so a 24-hour or day-first reader sees their own convention.
 * `locale` is for tests; the app passes none. A runtime without Intl falls back to the US style.
 */
function format(
  time: number,
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions,
  fallback: string,
): string {
  try {
    const text = new Date(time).toLocaleString(locale, options);
    // ICU puts a narrow no-break space before AM/PM; a plain space reads the same and compares simply.
    return text === "" ? fallback : text.replace(/\u202f/g, " ");
  } catch {
    return fallback;
  }
}

/** "9:41 AM" in a 12-hour locale, "09:41" in a 24-hour one. */
export function clock(time: number, locale?: string): string {
  const date = new Date(time);
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return format(
    time,
    locale,
    { hour: "numeric", minute: "2-digit" },
    `${hours % 12 === 0 ? 12 : hours % 12}:${minutes} ${hours < 12 ? "AM" : "PM"}`,
  );
}

/** The date in a note's row, as Notes shows it: the time today, then "Yesterday", a weekday, a short date. */
export function rowDate(time: number, now: number = Date.now(), locale?: string): string {
  const days = Math.round((startOfDay(now) - startOfDay(time)) / DAY);
  if (days <= 0) return clock(time, locale);
  if (days === 1) return "Yesterday";
  const date = new Date(time);
  if (days < 7)
    return format(
      time,
      locale,
      { weekday: "long" },
      ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][date.getDay()]!,
    );
  return format(
    time,
    locale,
    { dateStyle: "short" },
    `${date.getMonth() + 1}/${date.getDate()}/${String(date.getFullYear()).slice(-2)}`,
  );
}

/** "December 6, 2026 at 9:41 AM" */
export function longDate(time: number, locale?: string): string {
  const date = new Date(time);
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  return format(
    time,
    locale,
    { dateStyle: "long", timeStyle: "short" },
    `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} at ${clock(time)}`,
  );
}

/** The sync time in Settings: "Just now", "5 min ago", "2 hr ago", or "Never". */
export function lastSynced(time: number | undefined, now: number = Date.now(), locale?: string): string {
  if (time === undefined) return "Never";
  const elapsed = Math.max(0, now - time);
  if (elapsed < MINUTE) return "Just now";
  if (elapsed < 60 * MINUTE) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / (60 * MINUTE))} hr ago`;
  return rowDate(time, now, locale);
}

/** What a row shows as its title. */
export const noteTitle = (note: Pick<Note, "title" | "body">): string => {
  const title = note.title.trim();
  if (title !== "") return title;
  const first = firstLine(note.body);
  return first === "" ? "New Note" : first;
};

const firstLine = (text: string) =>
  text
    .split("\n")
    .find((line) => line.trim() !== "")
    ?.trim() ?? "";

/** The first line of the body that is not the title, collapsed to one line. */
export function preview(note: Pick<Note, "title" | "body">): string {
  const lines = note.body.split("\n").filter((line) => line.trim() !== "");
  // With no title, the first body line is the row's title already.
  const rest = note.title.trim() === "" ? lines.slice(1) : lines;
  return (rest[0] ?? "").replace(/\s+/g, " ").trim();
}

/** The subtitle of a row: "9:41 AM  Milk, eggs…". */
export function rowSubtitle(note: Pick<Note, "title" | "body" | "updatedAt">, now?: number, locale?: string): string {
  const detail = preview(note);
  const date = rowDate(note.updatedAt, now, locale);
  return detail === "" ? `${date}  No additional text` : `${date}  ${detail}`;
}

/** The live notes, newest edit first, optionally filtered by the search text in title or body. */
export function visibleNotes(all: readonly Note[], query = ""): Note[] {
  const needle = query.trim().toLowerCase();
  return all
    .filter((note) => note.deletedAt === null)
    .filter((note) => needle === "" || `${note.title}\n${note.body}`.toLowerCase().includes(needle))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
}

export const isBlank = (note: Pick<Note, "title" | "body">) => note.title.trim() === "" && note.body.trim() === "";

/** A random id that is unique across installs. */
export function newId(): string {
  const random = () =>
    Math.floor(Math.random() * 0x100000000)
      .toString(16)
      .padStart(8, "0");
  return `${Date.now().toString(36)}-${random()}${random()}`;
}

export function toWire(note: Note): WireNote {
  const { id, title, body, createdAt, updatedAt, deletedAt } = note;
  return { id, title, body, createdAt, updatedAt, deletedAt };
}

/**
 * Whether a note from the server replaces the local one. The newer edit wins, and a tie keeps the
 * local row, so a note the app just pushed does not count as a change when it comes back.
 */
export function remoteWins(local: Pick<Note, "updatedAt"> | undefined, remote: Pick<WireNote, "updatedAt">): boolean {
  return local === undefined || remote.updatedAt > local.updatedAt;
}

export interface SyncSummaryInput {
  enabled: boolean;
  online: boolean;
  pending: number;
  failed: number;
  pushing: boolean;
  pulling: boolean;
}

export type SyncLine =
  | { kind: "hidden" }
  | { kind: "syncing"; text: string }
  | { kind: "waiting"; text: string }
  | { kind: "failed"; text: string };

/** "1 change", "2 changes". */
export const changeCount = (count: number) => `${count} ${count === 1 ? "change" : "changes"}`;

/** The one quiet line under the list. Nothing at all while sync is off or everything is synced. */
export function syncLine(input: SyncSummaryInput): SyncLine {
  if (!input.enabled) return { kind: "hidden" };
  if (input.failed > 0 && !input.pushing && !input.pulling)
    return {
      kind: "failed",
      text:
        input.pending > 0
          ? `Couldn't sync ${changeCount(input.pending)}. Tap to retry.`
          : "Couldn't sync. Tap to retry.",
    };
  if (input.pushing || input.pulling) return { kind: "syncing", text: "Syncing…" };
  if (input.pending > 0)
    return {
      kind: "waiting",
      text: input.online
        ? `${changeCount(input.pending)} waiting to sync`
        : `${changeCount(input.pending)} waiting for a connection`,
    };
  return { kind: "hidden" };
}
