import type { Database, DatabaseOpts } from "@nitro-router/turso";

export type TursoOptions = DatabaseOpts;
export type TursoDatabase = Database;

/** Opens an offline local database. A URL explicitly opts into Turso sync. */
export async function turso(options: TursoOptions = { path: "app.db" }): Promise<TursoDatabase> {
  const { Database, installTurso, setHttpImpl } = await import("@nitro-router/turso");
  installTurso();
  if (options.url !== undefined) {
    const { Networking, RequestMethod } = await import("nitro-networking");
    setHttpImpl(async (url, request) => {
      const method: unknown = Reflect.get(RequestMethod, request.method.toUpperCase());
      if (typeof method !== "number") throw new TypeError(`Unsupported Turso HTTP method: ${request.method}`);
      // Copy views as well as buffers so only the requested bytes cross the bridge.
      const body = request.body;
      const bytes =
        body === undefined
          ? undefined
          : ArrayBuffer.isView(body)
            ? new Uint8Array(body.buffer, body.byteOffset, body.byteLength).slice().buffer
            : body;
      return Networking.fetch(url, { method, headers: { ...request.headers }, body: bytes });
    });
  }
  const db = new Database(options);
  await db.connect();
  return db;
}
