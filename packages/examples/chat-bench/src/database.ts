import { runMigrations, turso } from "@flyck/db";

// The app's local database. The root route's `beforeLoad` waits for it (through
// app/persist.ts), so the first screen shows what was stored. It must not import the router.
// It keeps what the user changes: the chats' flags, the messages they send and where each one
// is, the settings and the profile. The generated conversation itself is
// never stored: it is runtime data, parsed from the bundle (see README, "The benchmark's rules").

/** Each schema change, in order. Applied ones are recorded by name and hash; never edit one. */
export const MIGRATIONS = [
  {
    name: "20261209000000_chat",
    hash: "20261209000000_chat.v1",
    sql: [
      `CREATE TABLE chat_state (
        chat_id TEXT PRIMARY KEY NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0,
        favorite INTEGER NOT NULL DEFAULT 0,
        unread INTEGER NOT NULL DEFAULT 0,
        mentioned INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE messages (
        id TEXT PRIMARY KEY NOT NULL,
        chat_id TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'text',
        text TEXT NOT NULL DEFAULT '',
        media_uri TEXT,
        created_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending'
      )`,
      "CREATE INDEX messages_chat_idx ON messages (chat_id, created_at)",
      "CREATE TABLE kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)",
    ],
  },
  {
    name: "20261209010000_media_size",
    hash: "20261209010000_media_size.v1",
    sql: ["ALTER TABLE messages ADD COLUMN width INTEGER", "ALTER TABLE messages ADD COLUMN height INTEGER"],
  },
  {
    // Voice messages: the recording's length and its waveform, as a JSON array of levels.
    name: "20261209020000_voice",
    hash: "20261209020000_voice.v1",
    sql: ["ALTER TABLE messages ADD COLUMN duration_ms INTEGER", "ALTER TABLE messages ADD COLUMN waveform TEXT"],
  },
];

async function open() {
  const database = await turso({ path: "flyck-chat.db" });
  // Run here, not from the db plugin's `migrations` folder, so device harnesses, which render
  // without the app entry, migrate the same way. app.json registers the plugin bare.
  await runMigrations(database, MIGRATIONS);
  return database;
}

const database = open();
export default database;
