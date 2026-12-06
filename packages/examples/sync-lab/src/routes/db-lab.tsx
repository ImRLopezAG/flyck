import { useEffect, useState } from "react";
import { createFileRoute } from "nitro-router";
import { drizzle, runMigrations, turso } from "nitro-router/db";
import { sqliteTable, integer, text } from "drizzle-orm/sqlite-core";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

const rows = sqliteTable("lab_rows", { id: integer().primaryKey({ autoIncrement: true }), added: text().notNull() });

// Turso and Drizzle across a relaunch: one database file, migrated on open, whose row count must
// survive killing and relaunching the app. `myapp://db-lab` opens it.
async function open() {
  const db = await turso({ path: "db-lab.db" });
  await runMigrations(db, [
    {
      name: "rows",
      hash: "rows",
      sql: ["CREATE TABLE lab_rows (id INTEGER PRIMARY KEY AUTOINCREMENT, added TEXT NOT NULL)"],
    },
  ]);
  return db;
}

export const Route = createFileRoute("/db-lab")({
  screen: { title: "Database lab" },
  component: function DatabaseLab() {
    const [count, setCount] = useState<string>("loading");
    const refresh = async () => {
      const db = await open();
      try {
        setCount(String((await drizzle(db).select().from(rows)).length));
      } finally {
        db.close();
      }
    };
    useEffect(() => {
      refresh().catch((error: unknown) => setCount(`failed: ${String(error)}`));
    }, []);
    return (
      <Screen>
        <Text>{`rows: ${count}`}</Text>
        <Button
          label="Add a row"
          onPress={() =>
            void (async () => {
              const db = await open();
              try {
                await drizzle(db).insert(rows).values({ added: new Date().toISOString() });
              } finally {
                db.close();
              }
              await refresh();
            })().catch((error: unknown) => setCount(`failed: ${String(error)}`))
          }
        />
      </Screen>
    );
  },
});
