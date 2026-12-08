---
"@flyck/db": patch
---

Array-mode queries (used by drizzle) now read all rows with the Turso SDK's single bulk call and map them to arrays by column order, instead of awaiting a step and a native call per column for every row. Queries with duplicate column names still step row by row so no column is lost.
