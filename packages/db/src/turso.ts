import { databaseFromClient, type Database, type DatabaseOptions } from "./database";
/** Opens an offline local database. A URL explicitly opts into Turso sync. */
export async function openTurso(options: DatabaseOptions = { path: "app.db" }): Promise<Database> {
  const { Database: NativeDatabase, installTurso, setHttpImpl } = await import("./native");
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
  const db = new NativeDatabase(options);
  await db.connect();
  return databaseFromClient(db, options.path);
}

export { open as turso } from "./database";
