import database from "./database";
import { CHATS, type ChatSummary } from "./directory";
import { DEFAULT_PREFERENCES, getPreferences, onPreferencesChange, replacePreferences } from "./preferences";
import { getProfile, onProfileChange, replaceProfile } from "./profile";
import { chatStore } from "./store";
import { columnText, mergeChatState, parseStored, type ChatState } from "./persist-rules";

// What the user changes, kept in the local database (src/database.ts) and read back on launch:
// the chats' flags, the messages they send, the settings and the profile. Writes go one at a
// time, in order, so a quick toggle and its undo land as made.

type Database = Awaited<typeof database>;

let queue: Promise<unknown> = Promise.resolve();
/** Runs `work` after every earlier write. A failed write is logged and the next one still runs. */
function write(work: (db: Database) => Promise<unknown>) {
  const next = queue
    .then(async () => work(await database))
    .catch((error: unknown) => {
      console.warn("flyck-chat: could not save", error);
    });
  queue = next;
  return next;
}

/** Settles once every write so far has finished; for tests. */
export const flushWrites = () => queue;

// ---------- settings and profile ----------
const PREFERENCES_KEY = "preferences";
const PROFILE_KEY = "profile";

const writeKey = (key: string, value: unknown) =>
  write((db) =>
    db.run(
      "INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      key,
      JSON.stringify(value),
    ),
  );

// ---------- chats ----------
const flagsOf = (chat: ChatSummary): ChatState => ({
  chatId: chat.id,
  pinned: chat.pinned,
  archived: chat.archived,
  favorite: chat.favorite,
  unread: chat.unread,
  mentioned: chat.mentioned,
});

let savedFlags = new Map<string, ChatSummary>();

/** Writes the chats whose flags changed since the last write. */
function saveChats(chats: readonly ChatSummary[]) {
  const changed: ChatState[] = [];
  for (const chat of chats) {
    const last = savedFlags.get(chat.id);
    if (last === chat) continue;
    savedFlags.set(chat.id, chat);
    if (
      last?.pinned !== chat.pinned ||
      last.archived !== chat.archived ||
      last.favorite !== chat.favorite ||
      last.unread !== chat.unread ||
      last.mentioned !== chat.mentioned
    )
      changed.push(flagsOf(chat));
  }
  if (changed.length === 0) return;
  void write(async (db) => {
    for (const state of changed) {
      await db.run(
        `INSERT INTO chat_state (chat_id, pinned, archived, favorite, unread, mentioned) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(chat_id) DO UPDATE SET pinned = excluded.pinned, archived = excluded.archived,
           favorite = excluded.favorite, unread = excluded.unread, mentioned = excluded.mentioned`,
        state.chatId,
        Number(state.pinned),
        Number(state.archived),
        Number(state.favorite),
        state.unread,
        Number(state.mentioned),
      );
    }
  });
}

// ---------- loading ----------
async function loadSettings() {
  const db = await database;
  // One round trip on the serialized connection. A slow chat query must not delay the lock.
  const settings = await db.query("SELECT key, value FROM kv WHERE key IN (?, ?)", [PREFERENCES_KEY, PROFILE_KEY]);
  const preferences = parseStored(settings.find((row) => row.key === PREFERENCES_KEY)?.value);
  const profile = parseStored(settings.find((row) => row.key === PROFILE_KEY)?.value);
  replacePreferences({ ...DEFAULT_PREFERENCES, ...(preferences as object | undefined) });
  if (profile !== undefined) replaceProfile(profile as object);
  onPreferencesChange(() => void writeKey(PREFERENCES_KEY, getPreferences()));
  onProfileChange(() => void writeKey(PROFILE_KEY, getProfile()));
}

async function loadChats() {
  const db = await database;
  const rows = await db.query("SELECT chat_id, pinned, archived, favorite, unread, mentioned FROM chat_state");
  const states = rows.map((row): ChatState => ({
    chatId: columnText(row.chat_id),
    pinned: row.pinned === 1,
    archived: row.archived === 1,
    favorite: row.favorite === 1,
    unread: Number(row.unread),
    mentioned: row.mentioned === 1,
  }));
  const merged = mergeChatState(CHATS, states);
  savedFlags = new Map(merged.map((chat) => [chat.id, chat]));
  chatStore.setState(() => merged);
  chatStore.subscribe(saveChats);
}

export const settingsLoaded = loadSettings().catch((error: unknown) => {
  console.warn("flyck-chat: could not read settings", error);
});

/** Signed-in routes also need the saved chat flags before displaying or indexing any chats. */
export const persistedStateLoaded = Promise.all([
  settingsLoaded,
  loadChats().catch((error: unknown) => {
    console.warn("flyck-chat: could not read chat flags", error);
  }),
]).then(() => {});

// ---------- messages ----------
/**
 * Where the reader's own message is: waiting in the outbox, sent, read by the other side, or
 * refused. Messages from the conversation file have none: they were all read.
 */
export type SendStatus = "pending" | "sent" | "read" | "failed";

export interface StoredMessage {
  id: string;
  chatId: string;
  kind: "text" | "photo" | "video" | "voice";
  text: string;
  mediaUri?: string;
  /** A photo's or video's size in pixels, 0 when unknown. */
  width?: number;
  height?: number;
  /** A voice message's length and its waveform's levels, from 0 to 1. */
  durationMs?: number;
  waveform?: number[];
  /** Wall-clock seconds. */
  createdAt: number;
  status: SendStatus;
}

export const insertMessage = (message: StoredMessage) =>
  write((db) =>
    db.run(
      "INSERT OR REPLACE INTO messages (id, chat_id, kind, text, media_uri, width, height, duration_ms, waveform, created_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      message.id,
      message.chatId,
      message.kind,
      message.text,
      message.mediaUri ?? null,
      message.width ?? null,
      message.height ?? null,
      message.durationMs ?? null,
      message.waveform === undefined ? null : JSON.stringify(message.waveform),
      message.createdAt,
      message.status,
    ),
  );

export const setMessageStatus = (id: string, status: SendStatus) =>
  write((db) => db.run("UPDATE messages SET status = ? WHERE id = ?", status, id));

export const deleteMessage = (id: string) => write((db) => db.run("DELETE FROM messages WHERE id = ?", id));

/** A stored waveform, or none when the column holds something else. */
export function parseWaveform(text: string): number[] | undefined {
  const value = parseStored(text);
  return Array.isArray(value) && value.every((level) => typeof level === "number") ? (value as number[]) : undefined;
}

/** The messages the user sent in a chat, oldest first. */
export async function storedMessages(chatId: string): Promise<StoredMessage[]> {
  await queue;
  const db = await database;
  const rows = await db.query(
    "SELECT id, chat_id, kind, text, media_uri, width, height, duration_ms, waveform, created_at, status FROM messages WHERE chat_id = ? ORDER BY created_at, rowid",
    [chatId],
  );
  return rows.map((row) => ({
    id: columnText(row.id),
    chatId: columnText(row.chat_id),
    kind: row.kind as StoredMessage["kind"],
    text: columnText(row.text),
    ...(row.media_uri == null
      ? {}
      : { mediaUri: columnText(row.media_uri), width: Number(row.width ?? 0), height: Number(row.height ?? 0) }),
    ...(row.duration_ms == null ? {} : { durationMs: Number(row.duration_ms) }),
    ...(row.waveform == null ? {} : { waveform: parseWaveform(columnText(row.waveform)) }),
    createdAt: Number(row.created_at),
    status: row.status as SendStatus,
  }));
}

/** What the database holds, for Settings › Storage and data. */
export async function storageUsage(): Promise<{ bytes: number; messages: number; media: number }> {
  await queue;
  const db = await database;
  const [pages] = await db.query("PRAGMA page_count");
  const [size] = await db.query("PRAGMA page_size");
  const [counts] = await db.query(
    "SELECT COUNT(*) AS messages, SUM(CASE WHEN media_uri IS NULL THEN 0 ELSE 1 END) AS media FROM messages",
  );
  return {
    bytes: Number(Object.values(pages ?? {})[0] ?? 0) * Number(Object.values(size ?? {})[0] ?? 0),
    messages: Number(counts?.messages ?? 0),
    media: Number(counts?.media ?? 0),
  };
}

/** Deletes every sent message, for Settings › Storage and data. */
export const clearMessages = () => write((db) => db.run("DELETE FROM messages"));
