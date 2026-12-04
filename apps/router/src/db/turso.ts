import type { Database, DatabaseOpts } from "@nitro-router/turso";

export type TursoOptions = DatabaseOpts;
export type TursoDatabase = Database;

/** Opens an offline local database. A URL explicitly opts into Turso sync. */
export async function turso(options: TursoOptions = { path: "app.db" }): Promise<TursoDatabase> {
  const { Database, installTurso } = await import("@nitro-router/turso");
  installTurso();
  if (options.url !== undefined) {
    // The SDK's IO processor uses the global fetch interface. Nitro UI exposes Networking instead.
    const { Networking } = await import("nitro-networking");
    const host = globalThis as unknown as { fetch: unknown };
    host.fetch = Networking.fetch.bind(Networking);
  }
  const db = new Database(options);
  await db.connect();
  return db;
}
