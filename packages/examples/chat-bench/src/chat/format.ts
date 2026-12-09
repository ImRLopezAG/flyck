// Text formatting for the conversation. Timestamps in the data are wall-clock times written with a
// Z, so they are read with UTC getters; live messages are moved into the same space by wallNow().

const DAY = 86_400;
const pad = (value: number) => (value < 10 ? `0${value}` : `${value}`);

/** Seconds since the epoch on the phone's wall clock, in the data's "UTC means local" space. */
export const wallNow = (now = Date.now(), offsetMinutes = new Date(now).getTimezoneOffset()) =>
  Math.floor(now / 1000) - offsetMinutes * 60;

export const dayNumber = (seconds: number) => Math.floor(seconds / DAY);

/** "HH:MM" of a wall-clock time. */
export function clock(seconds: number): string {
  const date = new Date(seconds * 1000);
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** "m:ss" of a voice note. */
export const duration = (seconds: number) => `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The day separator's text, made when the separator is drawn so "Today" stays right after midnight. */
export function dayLabel(day: number, today: number): string {
  if (day === today) return "Today";
  if (day === today - 1) return "Yesterday";
  const date = new Date(day * DAY * 1000);
  const label = `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
  const year = date.getUTCFullYear();
  return year === new Date(today * DAY * 1000).getUTCFullYear() ? label : `${label} ${year}`;
}

// The time (and ticks) sit inside the bubble's last line. Trailing no-break en spaces keep room for
// them; the blank braille cell at the end stops the layout from trimming them as trailing space.
const ROOM_IN = "    ⠀";
const ROOM_OUT = "      ⠀";

/** The room kept after a message's text for its time, and its ticks when it is the reader's own. */
export const metaRoom = (me: boolean) => (me ? ROOM_OUT : ROOM_IN);

/** A message's text as drawn and measured: followed by room for its time. */
export const withMetaRoom = (text: string, me: boolean) => text + metaRoom(me);
