import { databaseFromClient, type Database, type DatabaseOptions } from "./database";
/** Opens an offline local database. A URL explicitly opts into Turso sync. */
export async function openTurso(options: DatabaseOptions = { path: "app.db" }): Promise<Database> {
  const { Database: NativeDatabase, installTurso, setHttpImpl } = await import("./native");
  installTurso();
  let syncUnavailable: Error | undefined;
  if (options.url !== undefined && setHttpImpl === undefined) {
    // Stock Turso calls the runtime's global `fetch`, which Nitro UI's Hermes does not define.
    // Production builds don't warn, so the state is also reported on syncStatus.error.
    syncUnavailable = new Error(SYNC_UNAVAILABLE);
    warnSyncUnavailable();
    const { url: _url, authToken: _authToken, ...local } = options;
    options = local;
  } else if (options.url !== undefined && setHttpImpl !== undefined) {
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
  return databaseFromClient(db, options.path, syncUnavailable);
}

const SYNC_UNAVAILABLE =
  "flyck: @flyck/db sync needs a setHttpImpl export in @tursodatabase/sync-react-native " +
  "(stock 0.8.4 lacks it; upstream support pending). The database opens local-only.";
let warned = false;
function warnSyncUnavailable(): void {
  if (warned || process.env.NODE_ENV === "production") return;
  warned = true;
  console.warn(SYNC_UNAVAILABLE);
}

export { open as turso } from "./database";
