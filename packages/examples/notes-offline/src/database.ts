import { drizzle, turso } from "@flyck/db";
import { installMockTransport } from "./transport";

// The database module `flyck/plugin/db` migrates before the first screen: it must not import
// the router. Opening it needs no network and no account.
async function open() {
  const client = await turso({ path: "notes.db" });
  const db = drizzle(client);
  installMockTransport(client);
  return db;
}

const database = open();
export default database;
