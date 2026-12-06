import type { TursoDatabase } from "nitro-router/db";
import type { PullResponse, PushRequest, WireNote } from "./protocol";
import { remoteWins } from "./logic";
import { loadSettings, saveSettings } from "./settings";

const REQUEST_TIMEOUT_MS = 15_000;

/** Where to sync and how far the last pull got. The app keeps both in its settings; tests supply their own. */
export interface TransportConfig {
  serverUrl(): Promise<string> | string;
  cursor(): Promise<number> | number;
  saveCursor(cursor: number): Promise<unknown> | unknown;
}

export const settingsConfig: TransportConfig = {
  serverUrl: async () => (await loadSettings()).serverUrl,
  cursor: async () => (await loadSettings()).cursor,
  saveCursor: (cursor) => saveSettings({ cursor }),
};

async function request<T>(config: TransportConfig, path: string, init?: { method: "POST"; body: string }): Promise<T> {
  const base = (await config.serverUrl()).replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: { "content-type": "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`The sync server answered ${response.status}.`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** The notes columns, named as the wire format names them. */
const COLUMNS = "id, title, body, created_at AS createdAt, updated_at AS updatedAt, deleted_at AS deletedAt";

/**
 * Sends every note with a local change, then marks the ones the server took as clean.
 *
 * `push()` and `pull()` run inside the database's own lock, which is not reentrant, so these use the
 * raw client: a Drizzle query here would wait for the lock its caller holds and never finish.
 */
export async function pushChanges(client: TursoDatabase, config: TransportConfig = settingsConfig): Promise<void> {
  const dirty = (await client.all(`SELECT ${COLUMNS} FROM notes WHERE dirty = 1`)) as unknown as WireNote[];
  if (dirty.length === 0) return;
  const body: PushRequest = { notes: dirty };
  await request(config, "/sync/push", { method: "POST", body: JSON.stringify(body) });
  // A note edited while the push was in flight has a newer `updated_at` and stays dirty.
  for (const note of dirty) await client.run("UPDATE notes SET dirty = 0 WHERE id = ? AND updated_at = ?", note.id, note.updatedAt);
}

/** Applies what changed on the server since the last pull. Returns whether any local note changed. */
export async function pullChanges(client: TursoDatabase, config: TransportConfig = settingsConfig): Promise<boolean> {
  const cursor = await config.cursor();
  const response = await request<PullResponse>(config, `/sync/pull?since=${cursor}`);
  let applied = 0;
  await client.exec("BEGIN");
  try {
    for (const remote of response.notes) {
      const local = (await client.get("SELECT updated_at AS updatedAt FROM notes WHERE id = ?", remote.id)) as
        | { updatedAt: number }
        | undefined;
      if (!remoteWins(local, remote)) continue;
      await client.run(
        `INSERT INTO notes (id, title, body, created_at, updated_at, deleted_at, dirty) VALUES (?, ?, ?, ?, ?, ?, 0)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, body = excluded.body, created_at = excluded.created_at,
           updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, dirty = 0`,
        remote.id,
        remote.title,
        remote.body,
        remote.createdAt,
        remote.updatedAt,
        remote.deletedAt,
      );
      applied++;
    }
    await client.exec("COMMIT");
  } catch (error) {
    await client.exec("ROLLBACK");
    throw error;
  }
  await config.saveCursor(response.cursor);
  return applied > 0;
}

/**
 * Points the database's `push()` and `pull()` at the mock sync server. A real Turso Cloud database
 * would sync through its own engine, opened with `turso({ path, url, authToken })`; the mock speaks
 * plain JSON instead, so the example runs with no account. Nothing calls these until sync is on.
 */
export function installMockTransport(client: TursoDatabase): void {
  client.push = () => pushChanges(client);
  client.pull = () => pullChanges(client);
}
